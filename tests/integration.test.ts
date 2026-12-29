import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import { config, pool, sleep } from "../packages/shared/db";
import { presets, workload } from "../packages/shared/schema";
import { collect, verify } from "../packages/verifier";
import { checkClean } from "../apps/runner/proxy";
const control = pool(config.control),
  sample = pool(config.sample),
  observer = pool(config.observer),
  base = "http://127.0.0.1:4200/api";
async function api(path: string, method = "GET", body?: unknown) {
  const r = await fetch(base + path, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await r.json();
  return { r, data };
}
async function start(id: string, mode = "fixed") {
  const { r, data } = await api("/runs", "POST", { scenarioId: id, mode });
  expect(r.status).toBe(202);
  return data.id as string;
}
async function finish(id: string) {
  const end = Date.now() + 50000;
  while (Date.now() < end) {
    const { data } = await api("/runs/" + id);
    if (!["queued", "running", "cancelling"].includes(data.status)) return data;
    await sleep(150);
  }
  throw Error("Timed out waiting for " + id);
}
async function saveEvidence(name: string, report: any) {
  await mkdir("evidence", { recursive: true });
  await writeFile("evidence/" + name + ".json", JSON.stringify(report, null, 2));
}
beforeAll(async () => {
  expect((await api("/environment")).data.ready).toBe(true);
});
afterAll(async () => {
  await Promise.all([control.end(), sample.end(), observer.end()]);
});
describe.sequential("real PostgreSQL + Toxiproxy integration", () => {
  it("API validates bounds, versions and observation role is read-only", async () => {
    const invalid = await api("/scenarios", "POST", { ...presets.healthy, target: "outside" });
    expect(invalid.r.status).toBe(400);
    const created = await api("/scenarios", "POST", {
      ...presets.healthy,
      name: "Version test",
      workload: { size: 2, concurrency: 1, seed: 7 },
    });
    expect(created.r.status).toBe(201);
    const edited = await api("/scenarios/" + created.data.id, "PUT", {
      version: 1,
      definition: { ...created.data.definition, name: "Version test edited" },
    });
    expect(edited.data.version).toBe(2);
    expect(
      (
        await api("/scenarios/" + created.data.id, "PUT", {
          version: 1,
          definition: created.data.definition,
        })
      ).r.status,
    ).toBe(409);
    expect(
      (
        await control.query("SELECT count(*)::int n FROM scenario_versions WHERE scenario_id=$1", [
          created.data.id,
        ])
      ).rows[0].n,
    ).toBe(2);
    await expect(
      observer.query("INSERT INTO sample_runs(id,mode) VALUES($1,'fixed')", [randomUUID()]),
    ).rejects.toThrow();
  });
  it("durable idempotency: same key+payload returns existing job; conflict and distinct keys", async () => {
    const id = randomUUID();
    await sample.query("INSERT INTO sample_runs(id,mode) VALUES($1,'fixed')", [id]);
    const payload = { value: 12, label: "test" };
    const send = async (key: string, p = payload) => {
      const r = await fetch(config.sampleURL + "/internal/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId: id, requestId: key, payload: p }),
      });
      return { status: r.status, data: await r.json() };
    };
    const a = await send("one"),
      b = await send("one"),
      c = await send("two"),
      d = await send("one", { value: 13, label: "test" });
    expect(a.status).toBe(202);
    expect(b.status).toBe(200);
    expect(b.data.id).toBe(a.data.id);
    expect(c.data.id).not.toBe(a.data.id);
    expect(d.status).toBe(409);
    expect(
      (await sample.query("SELECT count(*)::int n FROM jobs WHERE run_id=$1", [id])).rows[0].n,
    ).toBe(2);
  });
  it("healthy run passes accounting and actual report export", async () => {
    const r = await finish(await start("healthy"));
    expect(r.status).toBe("completed");
    expect(r.verdict).toBe("passed");
    expect(r.report.accounting).toMatchObject({
      planned: 20,
      accepted: 20,
      completed: 20,
      outputs: 20,
      duplicateOutputs: 0,
      pending: 0,
      failed: 0,
    });
    const exp = await api("/runs/" + r.id + "/export");
    expect(exp.data.accounting).toEqual(r.report.accounting);
    const md = await fetch(base + "/runs/" + r.id + "/export?format=md");
    expect(md.ok).toBe(true);
    expect(await md.text()).toContain("## Correctness assertions");
    expect(r.report.observations.events.some((e: any) => e.trace_id?.length === 32)).toBe(true);
    await saveEvidence("healthy", r.report);
  });
  it("real post-commit process crash: buggy duplicates, fixed atomic ledger passes", async () => {
    const a = await finish(await start("crash", "buggy"));
    await saveEvidence("buggy-crash", a.report);
    expect(a.status).toBe("completed");
    expect(a.verdict).toBe("failed");
    expect(a.report.accounting).toMatchObject({ completed: 20, outputs: 21, duplicateOutputs: 1 });
    expect(a.report.observations.sampleEvents.some((e: any) => e.kind === "crash_barrier")).toBe(
      true,
    );
    expect(
      a.report.observations.events.some((e: any) => e.kind === "worker_exit" && e.data.code === 73),
    ).toBe(true);
    expect(a.report.observations.sampleEvents.some((e: any) => e.kind === "lease_recovered")).toBe(
      true,
    );
    const res = await api("/runs/" + a.id + "/rerun", "POST", { mode: "fixed" });
    expect(res.r.status).toBe(202);
    const b = await finish(res.data.id);
    await saveEvidence("fixed-crash", b.report);
    expect(b.verdict).toBe("passed");
    expect(b.report.accounting).toMatchObject({ completed: 20, outputs: 20, duplicateOutputs: 0 });
    expect(b.report.observations.sampleEvents.some((e: any) => e.kind === "ledger_hit")).toBe(true);
    expect(
      b.report.observations.events.some((e: any) => e.kind === "worker_exit" && e.data.code === 73),
    ).toBe(true);
    const c = (await api("/compare?baseline=" + a.id + "&candidate=" + b.id)).data;
    expect(c.compatible).toBe(true);
    expect(c.baseline.report.accounting.duplicateOutputs).toBe(1);
    expect(c.candidate.report.accounting.duplicateOutputs).toBe(0);
    await saveEvidence("buggy-crash", a.report);
    await saveEvidence("fixed-crash", b.report);
    await saveEvidence("comparison", c);
  });
  it("verifier detects a deliberately corrupted stored fixture", async () => {
    const id = randomUUID(),
      job = randomUUID();
    const payload = workload(presets.healthy)[0].payload;
    await sample.query("INSERT INTO sample_runs(id,mode) VALUES($1,'fixed')", [id]);
    await sample.query(
      "INSERT INTO jobs(id,run_id,request_id,payload,payload_hash,state) VALUES($1,$2,'report-001',$3,'fixture','completed')",
      [job, id, payload],
    );
    const ev = await collect(observer, control, id);
    expect(
      verify(presets.healthy, ev).assertions.find((x) => x.id === "completed-output")?.passed,
    ).toBe(false);
  });
  it("real latency and connection interruption activate and restore dedicated proxy", async () => {
    for (const name of ["latency", "connection"]) {
      const r = await finish(await start(name));
      await saveEvidence(name, r.report);
      expect(r.report.faultObserved).toBe(true);
      expect(r.report.cleanup.ok).toBe(true);
      expect(r.report.observations.events.some((e: any) => e.kind === "fault_activated")).toBe(
        true,
      );
      expect(r.report.observations.events.some((e: any) => e.kind === "fault_restored")).toBe(true);
      if (name === "latency")
        expect(
          r.report.observations.dependencyAttempts.some((x: any) => x.ok && x.latency_ms >= 300),
        ).toBe(true);
      else expect(r.report.metrics.dependencyErrors).toBeGreaterThan(0);
      expect(r.verdict).toBe("passed");
      await checkClean();
      await saveEvidence(name, r.report);
    }
  });
  it("concurrent starts are serialized and cancellation preserves cleanup", async () => {
    const [a, b] = await Promise.all([
      api("/runs", "POST", { scenarioId: "latency" }),
      api("/runs", "POST", { scenarioId: "latency" }),
    ]);
    expect([a.r.status, b.r.status].sort()).toEqual([202, 409]);
    const run = a.r.status === 202 ? a.data : b.data;
    // Wait until network fault actually activated before cancellation.
    for (let i = 0; i < 80; i++) {
      const s = (await api("/runs/" + run.id)).data;
      if (s.events.some((e: any) => e.kind === "fault_activated")) break;
      if (i === 79) throw Error("Fault did not activate");
      await sleep(80);
    }
    expect((await api("/runs/" + run.id + "/cancel", "POST", {})).r.ok).toBe(true);
    const cancelled = await finish(run.id);
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.verdict).toBe("unavailable");
    expect(cancelled.report.cleanup.ok).toBe(true);
    await checkClean();
    await saveEvidence("cancelled", cancelled.report);
  });
  it("abrupt runner interruption reconciles stale run and removes its real toxic", async () => {
    const pid = Number(process.env.RF_TEST_RUNNER_PID);
    expect(pid).toBeGreaterThan(1);
    const definition = {
      ...presets.connection,
      name: "Interruption verification",
      workload: { size: 50, concurrency: 2, seed: 42 },
      fault: { type: "connection", durationMs: 5000 },
      observationMs: 20000,
    };
    const created = await api("/scenarios", "POST", definition);
    expect(created.r.status).toBe(201);
    const run = await start(created.data.id);
    for (let i = 0; i < 100; i++) {
      const s = (await api("/runs/" + run)).data;
      if (s.events.some((e: any) => e.kind === "fault_activated")) break;
      if (i === 99) throw Error("Fault did not activate");
      await sleep(80);
    }
    // PID is supplied exclusively by our own lab harness; no arbitrary process input.
    process.kill(pid, "SIGKILL");
    await sleep(200);
    const replacement = spawn(process.execPath, ["--import", "tsx", "apps/runner/index.ts"], {
      stdio: "ignore",
      env: process.env,
    });
    try {
      const r = await finish(run);
      expect(r.status).toBe("interrupted");
      expect(r.verdict).toBe("unavailable");
      expect(r.report.cleanup.ok).toBe(true);
      await checkClean();
      await saveEvidence("interrupted", r.report);
    } finally {
      replacement.kill("SIGTERM");
      await new Promise<void>((resolve) => {
        replacement.once("exit", () => resolve());
        setTimeout(resolve, 3000);
      });
    }
  });
});
