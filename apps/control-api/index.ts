import Fastify from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { config, pool, tx, event } from "../../packages/shared/db";
import { scenarioSchema } from "../../packages/shared/schema";
import { compare } from "../../packages/verifier";
import { markdownReport } from "../../packages/verifier/report";
import { checkProxy } from "../runner/proxy";
import { telemetry, span, shutdownTelemetry } from "../../packages/shared/telemetry";
telemetry("replayforge-control");
const control = pool(config.control),
  sample = pool(config.observer);
export const app = Fastify({
  logger: false,
  bodyLimit: 256 * 1024,
  requestIdHeader: false,
  genReqId: () => randomUUID(),
});
app.addHook("onRequest", async (req, reply) => {
  const origin = req.headers.origin;
  if (
    origin &&
    ![
      "http://localhost:4173",
      "http://127.0.0.1:4173",
      "http://localhost:" + config.apiPort,
      "http://127.0.0.1:" + config.apiPort,
    ].includes(origin)
  )
    return reply
      .code(403)
      .send({ error: "Only local lab origins are accepted", correlationId: req.id });
});
app.setErrorHandler((err: any, req, reply) => {
  const code =
    err.statusCode && err.statusCode <= 503
      ? err.statusCode
      : err.code === "23505"
        ? 409
        : err instanceof z.ZodError
          ? 400
          : 500;
  const message =
    err.code === "23505"
      ? "One active experiment is already using the sandbox"
      : code === 400
        ? "Invalid request: " + err.message.slice(0, 400)
        : code <= 503 && err.statusCode
          ? err.message
          : "Lab service unavailable; inspect readiness and local logs.";
  console.error(JSON.stringify({ requestId: req.id, code, message }));
  reply.code(code).send({ error: message, correlationId: req.id });
});
const notFound = () => Object.assign(new Error("Resource not found"), { statusCode: 404 });
const id = (p: unknown) => z.uuid().parse((p as any).id);
async function getRun(runId: string) {
  const row = (await control.query("SELECT * FROM runs WHERE id=$1", [runId])).rows[0];
  if (!row) throw notFound();
  return row;
}
async function listRuns() {
  return (
    await control.query(
      "SELECT id,scenario_id,scenario_version,snapshot,status,verdict,created_at,started_at,finished_at,error,report->'accounting' AS accounting,report->'metrics' AS metrics,report->'cleanup' AS cleanup FROM runs ORDER BY created_at DESC LIMIT 100",
    )
  ).rows;
}
async function createRun(snapshot: any, scenarioId: string, version: number) {
  const runner = (
    await control.query(
      "SELECT * FROM runner_readiness WHERE id='local' AND heartbeat>now()-interval '12 seconds'",
    )
  ).rows[0];
  if (!runner || !["ready", "busy"].includes(runner.state))
    throw Object.assign(Error("Runner is not ready. Open Environment and check services."), {
      statusCode: 503,
    });
  const run = randomUUID();
  await tx(control, async (c) => {
    await c.query(
      "INSERT INTO runs(id,scenario_id,scenario_version,snapshot,status) VALUES($1,$2,$3,$4,'queued')",
      [run, scenarioId, version, snapshot],
    );
    await event(c, run, "queued", "Run queued with immutable scenario snapshot");
  });
  return getRun(run);
}
app.get("/api/health", async () => ({ ok: true, service: "replayforge-control" }));
app.get("/api/environment", async () => {
  const checks = await Promise.all(
    [
      [
        "Control PostgreSQL",
        () => control.query("SELECT current_database() AS name").then((r) => r.rows[0].name),
      ],
      [
        "Sample observation PostgreSQL",
        () => sample.query("SELECT current_database() AS name").then((r) => r.rows[0].name),
      ],
      [
        "Sample API",
        () =>
          fetch(config.sampleURL + "/health", { signal: AbortSignal.timeout(2000) }).then(
            async (r) => {
              if (!r.ok) throw Error("Sample health failed");
              return "Sample API reachable";
            },
          ),
      ],
      [
        "Toxiproxy",
        () =>
          checkProxy().then((r) => {
            if (!r) throw Error("No proxy response");
            return "Toxiproxy API reachable";
          }),
      ],
      [
        "Runner",
        () =>
          control
            .query(
              "SELECT state,detail,heartbeat FROM runner_readiness WHERE id='local' AND heartbeat>now()-interval '12 seconds'",
            )
            .then((r) => {
              if (!r.rows[0] || !["ready", "busy"].includes(r.rows[0].state))
                throw Error(r.rows[0]?.detail || "Runner not reporting readiness");
              return r.rows[0].state + ": " + r.rows[0].detail;
            }),
      ],
    ].map(async ([name, fn]: any) => {
      try {
        return { name, ok: true, detail: await fn() };
      } catch (e) {
        return { name, ok: false, detail: (e as Error).message.slice(0, 180) };
      }
    }),
  );
  return {
    ready: checks.every((c) => c.ok),
    checks,
    telemetry: {
      instrumented: true,
      exporter: process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT
        ? "OTLP configured; collector delivery not guaranteed"
        : "Local OpenTelemetry console spans; remote viewer unavailable",
      viewer: process.env.TRACE_VIEWER_URL || null,
    },
  };
});
app.get(
  "/api/scenarios",
  async () =>
    (
      await control.query(
        "SELECT * FROM scenarios ORDER BY CASE id WHEN 'healthy' THEN 0 WHEN 'latency' THEN 1 WHEN 'connection' THEN 2 WHEN 'crash' THEN 3 ELSE 4 END,name",
      )
    ).rows,
);
app.post("/api/scenarios", async (req, reply) => {
  const s = scenarioSchema.parse(req.body),
    key = randomUUID();
  return reply.code(201).send(
    await tx(control, async (c) => {
      const row = (
        await c.query("INSERT INTO scenarios(id,name,definition) VALUES($1,$2,$3) RETURNING *", [
          key,
          s.name,
          s,
        ])
      ).rows[0];
      await c.query(
        "INSERT INTO scenario_versions(scenario_id,version,definition) VALUES($1,1,$2)",
        [key, s],
      );
      return row;
    }),
  );
});
app.put("/api/scenarios/:id", async (req) => {
  const key = z
    .string()
    .min(1)
    .max(80)
    .parse((req.params as any).id);
  const input = z
    .object({ version: z.number().int().positive(), definition: scenarioSchema })
    .parse(req.body);
  return tx(control, async (c) => {
    const row = (
      await c.query(
        "UPDATE scenarios SET name=$2,version=version+1,definition=$3,updated_at=now() WHERE id=$1 AND version=$4 RETURNING *",
        [key, input.definition.name, input.definition, input.version],
      )
    ).rows[0];
    if (!row)
      throw Object.assign(new Error("Scenario version changed; reload before saving"), {
        statusCode: 409,
      });
    await c.query(
      "INSERT INTO scenario_versions(scenario_id,version,definition) VALUES($1,$2,$3)",
      [key, row.version, input.definition],
    );
    return row;
  });
});
app.get("/api/runs", async () => listRuns());
app.post("/api/runs", async (req, reply) =>
  span("control.start", { correlation_id: req.id }, async () => {
    const body = z
      .object({ scenarioId: z.string().max(80), mode: z.enum(["buggy", "fixed"]).optional() })
      .strict()
      .parse(req.body);
    const row = (await control.query("SELECT * FROM scenarios WHERE id=$1", [body.scenarioId]))
      .rows[0];
    if (!row) throw notFound();
    const s = scenarioSchema.parse({
      ...row.definition,
      ...(body.mode ? { mode: body.mode } : {}),
    });
    return reply.code(202).send(await createRun(s, row.id, row.version));
  }),
);
app.post("/api/runs/:id/rerun", async (req, reply) => {
  const old = await getRun(id(req.params));
  const b = z
    .object({ mode: z.enum(["buggy", "fixed"]).optional() })
    .strict()
    .parse(req.body || {});
  return reply
    .code(202)
    .send(
      await createRun(
        scenarioSchema.parse({ ...old.snapshot, ...(b.mode ? { mode: b.mode } : {}) }),
        old.scenario_id,
        old.scenario_version,
      ),
    );
});
app.post("/api/runs/:id/cancel", async (req) => {
  const run = id(req.params);
  return tx(control, async (c) => {
    const row = (await c.query("SELECT * FROM runs WHERE id=$1 FOR UPDATE", [run])).rows[0];
    if (!row) throw notFound();
    if (!["queued", "running", "cancelling"].includes(row.status))
      throw Object.assign(Error("Run is not active"), { statusCode: 409 });
    if (row.status === "queued") {
      const report = {
        schemaVersion: 1,
        runId: run,
        scenario: row.snapshot,
        lifecycle: "cancelled",
        verdict: "unavailable",
        cleanup: { ok: true, detail: "No worker or proxy started" },
        observations: null,
        assertions: [],
        accounting: null,
        metrics: null,
      };
      await c.query(
        "UPDATE runs SET status='cancelled',cancel_requested=true,finished_at=now(),report=$2 WHERE id=$1",
        [run, report],
      );
    } else
      await c.query("UPDATE runs SET cancel_requested=true,status='cancelling' WHERE id=$1", [run]);
    await event(c, run, "cancel_requested", "Cancellation requested");
    return { ok: true };
  });
});
app.get("/api/runs/:id", async (req) => {
  const run = await getRun(id(req.params));
  const events = (await control.query("SELECT * FROM events WHERE run_id=$1 ORDER BY id", [run.id]))
    .rows;
  let sampleEvents: any[] = [];
  let progress = null;
  let observationError: null | string = null;
  try {
    sampleEvents = (
      await sample.query("SELECT * FROM sample_events WHERE run_id=$1 ORDER BY id", [run.id])
    ).rows;
    progress = (
      await sample.query(
        "SELECT count(*)::int accepted,count(*) FILTER (WHERE state='completed')::int completed,count(*) FILTER (WHERE state IN ('working','pending'))::int pending,count(*) FILTER (WHERE state='failed')::int failed FROM jobs WHERE run_id=$1",
        [run.id],
      )
    ).rows[0];
  } catch {
    observationError = "Sample observation unavailable";
  }
  return { ...run, events, sampleEvents, progress, observationError };
});
app.get("/api/compare", async (req) => {
  const q = z.object({ baseline: z.uuid(), candidate: z.uuid() }).parse(req.query);
  return compare(await getRun(q.baseline), await getRun(q.candidate));
});
app.get("/api/runs/:id/export", async (req, reply) => {
  const run = await getRun(id(req.params)),
    format = z
      .enum(["json", "md"])
      .default("json")
      .parse((req.query as any)?.format);
  if (!run.report) throw Object.assign(Error("Report not ready"), { statusCode: 409 });
  reply.header("Content-Disposition", "attachment; filename=replayforge-" + run.id + "." + format);
  if (format === "json") return reply.type("application/json").send(run.report);
  const r = run.report;
  return reply.type("text/markdown;charset=utf-8").send(markdownReport(r));
});
app.addHook("onClose", async () => {
  await Promise.all([control.end(), sample.end()]);
  await shutdownTelemetry();
});
process.once("SIGTERM", () => void app.close());
process.once("SIGINT", () => void app.close());
await app.listen({ port: config.apiPort, host: config.host });
