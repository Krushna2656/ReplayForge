import type pg from "pg";
import type { Scenario } from "../shared/schema";
import { workload } from "../shared/schema";
export type Evidence = {
  jobs: any[];
  outputs: any[];
  ledger: any[];
  sampleEvents: any[];
  dependencyAttempts: any[];
  attempts: any[];
  events: any[];
};
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  return Math.round(v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)] * 10) / 10;
}
export async function collect(observer: pg.Pool, control: pg.Pool, id: string): Promise<Evidence> {
  const c = await observer.connect();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const get = async (table: string) =>
      (
        await c.query(
          "SELECT * FROM " +
            table +
            " WHERE run_id=$1 ORDER BY " +
            (table === "operation_ledger" ? "request_id" : "id"),
          [id],
        )
      ).rows;
    const jobs = await get("jobs"),
      outputs = await get("outputs"),
      ledger = await get("operation_ledger"),
      sampleEvents = await get("sample_events"),
      dependencyAttempts = await get("dependency_attempts");
    await c.query("COMMIT");
    return {
      jobs,
      outputs,
      ledger,
      sampleEvents,
      dependencyAttempts,
      attempts: (await control.query("SELECT * FROM attempts WHERE run_id=$1 ORDER BY id", [id]))
        .rows,
      events: (await control.query("SELECT * FROM events WHERE run_id=$1 ORDER BY id", [id])).rows,
    };
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
const time = (x: unknown) => (x instanceof Date ? x.getTime() : new Date(String(x)).getTime());
export function verify(s: Scenario, e: Evidence) {
  const expected = new Map(workload(s).map((item) => [item.requestId, item.payload]));
  const jobs = e.jobs,
    outputs = e.outputs;
  const groups = new Map<string, any[]>();
  for (const out of outputs) {
    const a = groups.get(out.request_id) || [];
    a.push(out);
    groups.set(out.request_id, a);
  }
  const completed = jobs.filter((j) => j.state === "completed"),
    failed = jobs.filter((j) => j.state === "failed"),
    pending = jobs.filter((j) => j.state === "pending" || j.state === "working");
  const duplicates = [...groups]
    .filter(([, a]) => a.length > 1)
    .map(([requestId, a]) => ({ requestId, outputIds: a.map((o) => o.id) }));
  const missing = completed
    .filter((j) => !(groups.get(j.request_id) || []).length)
    .map((j) => ({ jobId: j.id, requestId: j.request_id }));
  // Compare payload fields rather than JSON serialization order (PostgreSQL jsonb canonicalizes keys).
  const malformed = jobs.filter((j) => {
    const x = expected.get(j.request_id);
    return !x || j.payload.value !== x.value || j.payload.label !== x.label;
  });
  const badState = jobs.filter(
    (j) => j.state === "failed" && (groups.get(j.request_id) || []).length > 0,
  );
  const orphan = outputs.filter(
    (o) => !jobs.some((j) => j.id === o.job_id && j.request_id === o.request_id),
  );
  const badLedger =
    s.mode === "fixed"
      ? [
          ...outputs.filter(
            (o) =>
              !e.ledger.some(
                (l) =>
                  l.request_id === o.request_id && l.output_id === o.id && l.job_id === o.job_id,
              ),
          ),
          ...e.ledger.filter(
            (l) =>
              !outputs.some(
                (o) =>
                  l.request_id === o.request_id && l.output_id === o.id && l.job_id === o.job_id,
              ),
          ),
        ]
      : [];
  const badOutput = outputs.filter((o) => {
    const j = jobs.find((j) => j.id === o.job_id);
    return j && (o.result.label !== j.payload.label || o.result.score !== j.payload.value * 2);
  });
  const jobKeys = new Set(jobs.map((j) => j.request_id));
  const httpAccepted = new Set(e.attempts.filter((a) => a.accepted).map((a) => a.request_id));
  const absent = [...httpAccepted].filter((k) => !jobKeys.has(k));
  const accounting =
    jobs.length === jobKeys.size &&
    jobs.length === completed.length + failed.length + pending.length &&
    absent.length === 0 &&
    malformed.length === 0;
  const assertions = [
    {
      id: "accounting",
      label: "Accepted jobs reconcile",
      passed: accounting,
      evidence: {
        absent,
        malformed: malformed.map((j) => j.id),
        accepted: jobs.length,
        completed: completed.length,
        failed: failed.length,
        pending: pending.length,
      },
    },
    {
      id: "unique-output",
      label: "No duplicate persisted outputs",
      passed: duplicates.length === 0,
      evidence: duplicates,
    },
    {
      id: "completed-output",
      label: "Completed jobs have a persisted output",
      passed: missing.length === 0,
      evidence: missing,
    },
    {
      id: "job-output-consistency",
      label: "Job / output / ledger consistency",
      passed: !badState.length && !orphan.length && !badLedger.length && !badOutput.length,
      evidence: {
        failedWithOutput: badState.map((j) => j.id),
        orphan: orphan.map((o) => o.id),
        ledgerMismatch: badLedger.map((o) => o.id || o.output_id),
        payloadMismatch: badOutput.map((o) => o.id),
      },
    },
  ];
  const count = {
    planned: s.workload.size,
    accepted: jobs.length,
    completed: completed.length,
    failed: failed.length,
    pending: pending.length,
    unaccepted: [...expected.keys()].filter((k) => !jobKeys.has(k)).length,
    outputs: outputs.length,
    duplicateOutputs: duplicates.reduce((a, x) => a + x.outputIds.length - 1, 0),
    duplicateOperations: duplicates.length,
    rejectedAttempts: e.attempts.filter((a) => !a.accepted).length,
    httpRetries: e.attempts.filter((a) => a.attempt > 1).length,
  };
  return {
    assertions,
    accounting: count,
    evidence: {
      duplicates,
      missing,
      inconsistent: [...badState, ...orphan, ...badLedger].map((x) => x.id),
    },
  };
}
export function metrics(e: Evidence, started: string, cutoff: string) {
  const start = time(started),
    end = time(cutoff),
    duration = Math.max(0, (end - start) / 1000);
  const http = e.attempts.map((a) => Number(a.latency_ms)),
    deps = e.dependencyAttempts.map((a) => Number(a.latency_ms));
  const completed = e.jobs.filter((j) => j.state === "completed" && j.completed_at);
  const completion = completed.map((j) => time(j.completed_at) - time(j.accepted_at));
  const restored = e.events.find((x) => x.kind === "fault_restored"),
    crash = e.events.find((x) => x.kind === "worker_exit" && x.data?.code === 73);
  const criterion = restored
    ? e.dependencyAttempts.find((x) => x.ok && time(x.at) >= time(restored.at))
    : crash
      ? e.sampleEvents.find(
          (x) =>
            x.kind === "acknowledged" &&
            time(x.at) >= time(crash.at) &&
            x.request_id === crash.data?.requestId,
        )
      : null;
  const reference = restored || crash;
  return {
    windowSeconds: Math.round(duration * 1000) / 1000,
    httpAttempts: http.length,
    httpErrorRate: http.length
      ? (http.length - e.attempts.filter((x) => x.accepted).length) / http.length
      : null,
    httpP50: percentile(http, 0.5),
    httpP95: percentile(http, 0.95),
    dependencyAttempts: deps.length,
    dependencyErrors: e.dependencyAttempts.filter((x) => !x.ok).length,
    dependencyP50: percentile(deps, 0.5),
    dependencyP95: percentile(deps, 0.95),
    completedSamples: completion.length,
    completionP50: percentile(completion, 0.5),
    completionP95: percentile(completion, 0.95),
    throughput: duration > 0 ? completed.length / duration : null,
    recoveryMs:
      criterion && reference ? Math.max(0, time(criterion.at) - time(reference.at)) : null,
    recoveryCriterion: restored
      ? "First successful dependency response after restoration"
      : crash
        ? "Designated job acknowledgement after worker exit"
        : "Not applicable",
    method:
      "Nearest-rank p50/p95; milliseconds; observed completions only; throughput = completed jobs / full observation window.",
  };
}
export function compare(a: any, b: any) {
  const normalize = (s: Scenario) =>
    JSON.stringify([
      s.target,
      s.workload.size,
      s.workload.concurrency,
      s.workload.seed,
      s.fault,
      s.observationMs,
      [...s.assertions].sort(),
    ]);
  const compatible = normalize(a.snapshot) === normalize(b.snapshot);
  const diffs = {
    mode: [a.snapshot.mode, b.snapshot.mode],
    workload: [a.snapshot.workload, b.snapshot.workload],
    fault: [a.snapshot.fault, b.snapshot.fault],
    observationMs: [a.snapshot.observationMs, b.snapshot.observationMs],
    environment: [a.report?.environment ?? null, b.report?.environment ?? null],
  };
  const delta = (key: string) =>
    compatible &&
    typeof a.report?.metrics?.[key] === "number" &&
    typeof b.report?.metrics?.[key] === "number"
      ? b.report.metrics[key] - a.report.metrics[key]
      : null;
  return {
    compatible,
    diffs,
    baseline: a,
    candidate: b,
    deltas: {
      httpP95: delta("httpP95"),
      completionP95: delta("completionP95"),
      throughput: delta("throughput"),
      recoveryMs: delta("recoveryMs"),
    },
  };
}
