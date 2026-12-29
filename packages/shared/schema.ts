import { z } from "zod";
import healthy from "../../scenarios/healthy.json";
import latency from "../../scenarios/latency.json";
import connection from "../../scenarios/connection.json";
import crash from "../../scenarios/crash.json";
export const scenarioSchema = z
  .object({
    name: z.string().trim().min(1).max(90),
    description: z.string().max(600),
    target: z.literal("report-lab"),
    mode: z.enum(["buggy", "fixed"]),
    workload: z.object({
      size: z.number().int().min(1).max(200),
      concurrency: z.number().int().min(1).max(10),
      seed: z.number().int().min(0).max(2147483647),
    }),
    fault: z.discriminatedUnion("type", [
      z.object({ type: z.literal("none") }),
      z.object({
        type: z.literal("latency"),
        latencyMs: z.number().int().min(50).max(900),
        durationMs: z.number().int().min(100).max(5000),
      }),
      z.object({ type: z.literal("connection"), durationMs: z.number().int().min(100).max(5000) }),
      z.object({ type: z.literal("crash"), requestIndex: z.number().int().min(0).max(199) }),
    ]),
    observationMs: z.number().int().min(2000).max(45000),
    assertions: z
      .array(z.enum(["accounting", "unique-output", "completed-output", "job-output-consistency"]))
      .length(4),
  })
  .strict()
  .superRefine((s, ctx) => {
    if (new Set(s.assertions).size !== 4)
      ctx.addIssue({
        code: "custom",
        message: "All four correctness assertions must be enabled",
        path: ["assertions"],
      });
    if (s.fault.type === "crash" && s.fault.requestIndex >= s.workload.size)
      ctx.addIssue({
        code: "custom",
        message: "Crash request must be inside workload",
        path: ["fault"],
      });
    if ("durationMs" in s.fault && s.fault.durationMs + 1000 >= s.observationMs)
      ctx.addIssue({
        code: "custom",
        message: "Observation must extend at least 1s after fault",
        path: ["observationMs"],
      });
  });
export type Scenario = z.infer<typeof scenarioSchema>;
export const requestSchema = z
  .object({
    runId: z.uuid(),
    requestId: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
    payload: z
      .object({ value: z.number().int().min(0).max(10000), label: z.string().min(1).max(100) })
      .strict(),
  })
  .strict();
export const presetIds = ["healthy", "latency", "connection", "crash"] as const;
export const presets: Record<string, Scenario> = Object.fromEntries(
  [healthy, latency, connection, crash].map((v) => [v.id, scenarioSchema.parse(v.definition)]),
);
export function workload(s: Scenario) {
  let state = s.workload.seed >>> 0;
  return Array.from({ length: s.workload.size }, (_, i) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return {
      requestId: "report-" + String(i + 1).padStart(3, "0"),
      payload: { value: state % 10001, label: "Synthetic report " + (i + 1) },
    };
  });
}
