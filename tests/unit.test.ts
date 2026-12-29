import { describe, it, expect } from "vitest";
import { presets, scenarioSchema, workload } from "../packages/shared/schema";
import { verify, percentile, compare, type Evidence } from "../packages/verifier";
const empty = (): Evidence => ({
  jobs: [],
  outputs: [],
  ledger: [],
  events: [],
  sampleEvents: [],
  dependencyAttempts: [],
  attempts: [],
});
describe("scenario contracts", () => {
  it("rejects arbitrary target, invalid workload, invalid fault and missing assertions", () => {
    expect(
      scenarioSchema.safeParse({ ...presets.healthy, target: "https://outside.test" }).success,
    ).toBe(false);
    expect(
      scenarioSchema.safeParse({
        ...presets.healthy,
        workload: { size: 201, concurrency: 11, seed: 1 },
      }).success,
    ).toBe(false);
    expect(
      scenarioSchema.safeParse({ ...presets.crash, fault: { type: "crash", requestIndex: 20 } })
        .success,
    ).toBe(false);
    expect(
      scenarioSchema.safeParse({
        ...presets.latency,
        fault: { type: "latency", latencyMs: 2000, durationMs: 250 },
      }).success,
    ).toBe(false);
    expect(
      scenarioSchema.safeParse({ ...presets.healthy, assertions: ["unique-output"] }).success,
    ).toBe(false);
  });
  it("uses deterministic workloads and distinct logical request IDs", () => {
    expect(workload(presets.healthy)).toEqual(workload(presets.crash));
    expect(new Set(workload(presets.healthy).map((x) => x.requestId)).size).toBe(20);
  });
  it("documents nearest-rank percentiles and empty observations", () => {
    expect(percentile([10, 1, 3, 5], 0.5)).toBe(3);
    expect(percentile([10, 1, 3, 5], 0.95)).toBe(10);
    expect(percentile([], 0.95)).toBeNull();
  });
  it("flags deliberately inconsistent persisted evidence", () => {
    const e = empty();
    e.jobs = [
      {
        id: "a",
        request_id: "report-001",
        state: "completed",
        payload: workload(presets.healthy)[0].payload,
      },
    ];
    e.outputs = [{ id: "orphan", job_id: "missing", request_id: "other" }];
    const v = verify(presets.healthy, e);
    expect(v.assertions.find((a) => a.id === "completed-output")?.passed).toBe(false);
    expect(v.assertions.find((a) => a.id === "job-output-consistency")?.passed).toBe(false);
  });
  it("does not produce deltas for mismatched scenarios", () => {
    const a = { snapshot: presets.healthy, report: { metrics: { httpP95: 1 } } },
      b = { snapshot: presets.crash, report: { metrics: { httpP95: 2 } } };
    expect(compare(a, b).compatible).toBe(false);
    expect(compare(a, b).deltas.httpP95).toBeNull();
  });
});
