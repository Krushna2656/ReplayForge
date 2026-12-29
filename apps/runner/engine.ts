import { spawn, type ChildProcess } from "node:child_process";
import os from "node:os";
import type pg from "pg";
import { config, event, sleep, tx } from "../../packages/shared/db";
import { scenarioSchema, workload, type Scenario } from "../../packages/shared/schema";
import { collect, verify, metrics } from "../../packages/verifier";
import { activate, restore, checkClean } from "./proxy";
import { span, outgoingHeaders } from "../../packages/shared/telemetry";
type Services = { control: pg.Pool; sample: pg.Pool; observer: pg.Pool };
const env = () => ({
  node: process.version,
  platform: os.platform(),
  arch: os.arch(),
  logicalCores: os.cpus().length,
  memoryBytes: os.totalmem(),
  clock: "wall clock UTC; latency via performance.now()",
  sampleVersion: "1.0.0",
  leaseMs: config.leaseMs,
});
export async function pulse(db: pg.Pool, state: string, detail: string) {
  await db.query(
    "INSERT INTO runner_readiness(id,heartbeat,state,detail) VALUES('local',now(),$1,$2) ON CONFLICT(id) DO UPDATE SET heartbeat=now(),state=excluded.state,detail=excluded.detail",
    [state, detail],
  );
}
export async function queued(control: pg.Pool) {
  return tx(control, async (c) => {
    const row = (
      await c.query(
        "SELECT * FROM runs WHERE status='queued' ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED",
      )
    ).rows[0];
    if (!row) return null;
    return (
      await c.query(
        "UPDATE runs SET status='running',started_at=now(),heartbeat_at=now() WHERE id=$1 RETURNING *",
        [row.id],
      )
    ).rows[0];
  });
}
class Worker {
  ready = false;
  child: ChildProcess | null = null;
  exit: Promise<void> | null = null;
  stopping = false;
  failure: Error | null = null;
  events: Promise<void> = Promise.resolve();
  constructor(
    private control: pg.Pool,
    private id: string,
    private s: Scenario,
  ) {}
  start() {
    if (this.stopping) return;
    this.ready = false;
    const vars = { ...process.env };
    delete vars.CONTROL_DATABASE_URL;
    delete vars.OBSERVER_DATABASE_URL;
    vars.RF_PARENT_TRACE = JSON.stringify(outgoingHeaders());
    this.child = spawn(process.execPath, ["--import", "tsx", "apps/sample/worker.ts", this.id], {
      env: vars,
      stdio: ["ignore", "inherit", "inherit", "ipc"],
    });
    const child = this.child;
    child.on("message", (msg) => {
      if (msg === "ready") this.ready = true;
    });
    this.exit = new Promise((resolve) => {
      child.once("error", (e) => {
        this.failure = e;
        resolve();
      });
      child.once("exit", (code, signal) => {
        this.events = this.events
          .then(async () => {
            await event(this.control, this.id, "worker_exit", "Sample worker process exited", {
              code,
              signal,
              requestId:
                this.s.fault.type === "crash"
                  ? workload(this.s)[this.s.fault.requestIndex].requestId
                  : null,
            });
            if (!this.stopping) {
              if (code === 73) {
                await event(
                  this.control,
                  this.id,
                  "worker_restarted",
                  "Supervisor restarting worker; persisted lease must expire",
                );
                this.start();
              } else this.failure = new Error("Unexpected sample worker exit " + (code ?? signal));
            }
          })
          .catch((e) => {
            this.failure = e;
          });
        resolve();
      });
    });
  }
  async waitReady(deadline: number) {
    while (!this.ready) {
      if (this.failure) throw this.failure;
      if (Date.now() >= deadline) throw Error("Worker did not become ready before deadline");
      await sleep(50);
    }
  }
  async stop() {
    this.stopping = true;
    const child = this.child;
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await Promise.race([this.exit, sleep(2000)]);
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
        await this.exit;
      }
    }
    await this.events;
  }
}
async function submit(control: pg.Pool, id: string, s: Scenario, stop: () => boolean) {
  const requests = workload(s);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: s.workload.concurrency }, async () => {
      while (!stop()) {
        const item = requests[cursor++];
        if (!item) return;
        for (let attempt = 1; attempt <= 3 && !stop(); attempt++) {
          const now = performance.now();
          let status: number | null = null,
            error: string | null = null,
            accepted = false;
          try {
            const r = await fetch(config.sampleURL + "/internal/reports", {
              method: "POST",
              headers: { "Content-Type": "application/json", ...outgoingHeaders() },
              body: JSON.stringify({ runId: id, ...item }),
              signal: AbortSignal.timeout(1500),
            });
            status = r.status;
            accepted = r.ok;
            await r.text();
            if (!accepted) error = "HTTP " + status;
          } catch {
            error = "Submission connection failed or timed out";
          }
          await control.query(
            "INSERT INTO attempts(run_id,request_id,attempt,latency_ms,status,error,accepted) VALUES($1,$2,$3,$4,$5,$6,$7)",
            [id, item.requestId, attempt, performance.now() - now, status, error, accepted],
          );
          if (accepted || status === 409 || status === 400) break;
          await sleep(100);
        }
      }
    }),
  );
}
export async function execute(services: Services, row: any, shutdown: () => boolean = () => false) {
  const { control, sample, observer } = services,
    id = row.id,
    s = scenarioSchema.parse(row.snapshot),
    start = new Date(row.started_at).toISOString();
  return span("runner.experiment", { run_id: id, scenario: s.name, mode: s.mode }, async () => {
    let worker: Worker | null = null,
      status = "completed",
      verdict = "unavailable",
      error: string | null = null,
      cleanup: { ok: boolean; detail: string },
      stop = false,
      submission: Promise<void> | null = null,
      submissionError: unknown = null,
      activated = false,
      restored = false;
    const deadline = Date.now() + s.observationMs;
    let restoreAt = Infinity;
    const state = async () => {
      const r = (
        await control.query(
          "UPDATE runs SET heartbeat_at=now() WHERE id=$1 RETURNING cancel_requested",
          [id],
        )
      ).rows[0];
      await pulse(control, "busy", id);
      return r.cancel_requested;
    };
    try {
      await checkClean();
      await event(control, id, "run_started", "Scenario snapshot locked", {
        mode: s.mode,
        workload: s.workload,
        fault: s.fault,
        observationMs: s.observationMs,
      });
      await sample.query("INSERT INTO sample_runs(id,mode,fail_request) VALUES($1,$2,$3)", [
        id,
        s.mode,
        s.fault.type === "crash" ? workload(s)[s.fault.requestIndex].requestId : null,
      ]);
      if (s.fault.type !== "none")
        await event(
          control,
          id,
          "fault_scheduled",
          "Fault scheduled before workload or on designated first commit",
          { scheduledAt: new Date().toISOString(), fault: s.fault },
        );
      // Wait until the actual worker has opened its database connection before arming a timed network fault.
      worker = new Worker(control, id, s);
      worker.start();
      await worker.waitReady(Math.min(deadline, Date.now() + 15000));
      if (shutdown()) throw Error("Runner stopped before workload");
      if (await state()) {
        throw Object.assign(Error("Cancelled before workload"), { cancelled: true });
      }
      if (s.fault.type === "latency" || s.fault.type === "connection") {
        const actual = await activate(id, s.fault);
        activated = true;
        restoreAt = Date.now() + s.fault.durationMs;
        await event(control, id, "fault_activated", "Toxiproxy confirmed run-owned toxic", actual);
      }
      let submitted = false;
      submission = submit(control, id, s, () => stop || shutdown() || Date.now() >= deadline)
        .catch((e) => {
          submissionError = e;
        })
        .finally(() => {
          submitted = true;
        });
      for (;;) {
        if (shutdown()) {
          status = "interrupted";
          break;
        }
        if (await state()) {
          status = "cancelled";
          break;
        }
        if (worker.failure) throw worker.failure;
        if (submissionError) throw submissionError;
        if (activated && !restored && Date.now() >= restoreAt) {
          await restore(id);
          restored = true;
          await event(
            control,
            id,
            "fault_restored",
            "Run-owned toxic removed and absence observed",
          );
        }
        const counts = (
          await sample.query(
            "SELECT count(*)::int total,count(*) FILTER(WHERE state IN ('pending','working'))::int pending FROM jobs WHERE run_id=$1",
            [id],
          )
        ).rows[0];
        if (submitted && counts.pending === 0 && (!activated || restored)) break;
        if (Date.now() >= deadline) {
          await event(
            control,
            id,
            "cutoff",
            "Observation deadline reached; pending work preserved",
          );
          break;
        }
        await sleep(100);
      }
    } catch (e) {
      if ((e as any).cancelled) {
        status = "cancelled";
      } else if (shutdown()) {
        status = "interrupted";
      } else {
        status = "error";
        error = (e as Error).message;
        await event(control, id, "infrastructure_error", error).catch(() => {});
      }
    } finally {
      stop = true;
      await submission?.catch(() => {});
      try {
        await worker?.stop();
        await restore(id);
        if (activated && !restored) {
          await event(control, id, "fault_restored", "Fault removed during cleanup");
        }
        cleanup = { ok: true, detail: "Worker stopped; run-owned toxic absent" };
      } catch (e) {
        cleanup = { ok: false, detail: (e as Error).message };
        status = "error";
        error = cleanup.detail;
      }
      await event(control, id, "cleanup", cleanup.detail, { ok: cleanup.ok }).catch(() => {});
    }
    const cutoff = new Date().toISOString();
    let report: any = {
      schemaVersion: 1,
      runId: id,
      scenario: s,
      environment: env(),
      startedAt: start,
      cutoff,
      lifecycle: status,
      verdict,
      cleanup,
      error,
      observations: null,
      assertions: [],
      accounting: null,
      metrics: null,
      faultObserved: false,
    };
    try {
      const e = await collect(observer, control, id),
        v = verify(s, e),
        m = metrics(e, start, cutoff);
      const activation = e.events.find((x) => x.kind === "fault_activated");
      const restoration = e.events.find((x) => x.kind === "fault_restored");
      const windowStart = activation ? new Date(activation.at).getTime() : Infinity,
        windowEnd = restoration ? new Date(restoration.at).getTime() : Date.now();
      const impact = e.dependencyAttempts.some((x) => {
        const begin = new Date(x.at).getTime() - Number(x.latency_ms);
        return (
          begin >= windowStart - 10 &&
          begin <= windowEnd &&
          (s.fault.type === "latency"
            ? x.ok && x.latency_ms >= s.fault.latencyMs * 0.8
            : s.fault.type === "connection" && !x.ok)
        );
      });
      const crashObserved =
        e.sampleEvents.some((x) => x.kind === "crash_barrier") &&
        e.events.some((x) => x.kind === "worker_exit" && x.data?.code === 73);
      const faultObserved =
        s.fault.type === "none" || s.fault.type === "crash"
          ? s.fault.type === "none" || crashObserved
          : !!activation && impact;
      const completeEvidence =
        cleanup.ok &&
        status === "completed" &&
        faultObserved &&
        v.accounting.pending === 0 &&
        v.accounting.unaccepted === 0 &&
        v.accounting.failed === 0;
      verdict = completeEvidence
        ? v.assertions.every((x) => x.passed)
          ? "passed"
          : "failed"
        : "unavailable";
      if (
        status === "completed" &&
        v.assertions.some((x) => !x.passed) &&
        cleanup.ok &&
        faultObserved
      )
        verdict = "failed";
      report = {
        ...report,
        verdict,
        faultObserved,
        faultActivationObserved: s.fault.type === "crash" ? crashObserved : !!activation,
        faultImpactObserved: s.fault.type === "crash" ? crashObserved : impact,
        metrics: m,
        accounting: v.accounting,
        assertions: v.assertions,
        observations: e,
        evidence: v.evidence,
      };
    } catch (e) {
      report.error = "Observation failed: " + (e as Error).message;
      verdict = "unavailable";
    }
    await control.query(
      "UPDATE runs SET status=$2,verdict=$3,finished_at=now(),report=$4,error=$5 WHERE id=$1",
      [id, status, verdict, report, error || report.error],
    );
    return report;
  });
}
export async function reconcile(services: Services) {
  const { control, observer } = services;
  for (const row of (
    await control.query(
      "SELECT * FROM runs WHERE status IN ('running','cancelling') OR (status='interrupted' AND report->'cleanup'->>'ok'='false')",
    )
  ).rows) {
    let cleanup = { ok: false, detail: "Restoration unavailable" };
    try {
      await restore(row.id);
      cleanup = { ok: true, detail: "Stale run-owned toxic removed or absent" };
    } catch (e) {
      cleanup.detail = (e as Error).message;
    }
    let observations = null,
      accounting = null,
      observedMetrics = null;
    const cutoff = new Date().toISOString();
    try {
      observations = await collect(observer, control, row.id);
      accounting = verify(scenarioSchema.parse(row.snapshot), observations).accounting;
      if (row.started_at)
        observedMetrics = metrics(observations, new Date(row.started_at).toISOString(), cutoff);
    } catch {}
    const report = {
      schemaVersion: 1,
      runId: row.id,
      scenario: row.snapshot,
      environment: env(),
      lifecycle: "interrupted",
      verdict: "unavailable",
      cutoff,
      cleanup,
      observations,
      assertions: [],
      accounting,
      metrics: observedMetrics,
      faultObserved: observations?.events.some((x) => x.kind === "fault_activated") ?? false,
      error: "Runner restarted before observation completed",
    };
    await event(
      control,
      row.id,
      "reconciled",
      "Stale run interrupted; never marked passed",
      cleanup,
    );
    await control.query(
      "UPDATE runs SET status='interrupted',verdict='unavailable',finished_at=now(),report=$2,error=$3 WHERE id=$1",
      [row.id, report, report.error],
    );
  }
  await checkClean();
}
