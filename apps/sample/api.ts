import Fastify from "fastify";
import { config, pool } from "../../packages/shared/db";
import { requestSchema } from "../../packages/shared/schema";
import { accept } from "./jobs";
import { context } from "@opentelemetry/api";
import {
  telemetry,
  span,
  incomingContext,
  shutdownTelemetry,
} from "../../packages/shared/telemetry";
telemetry("replayforge-sample-api");
const db = pool(config.sample);
export const app = Fastify({ logger: false });
app.get("/health", async () => {
  await db.query("SELECT 1");
  return { ok: true, component: "sample-api" };
});
app.get("/internal/dependency", async (req) =>
  context.with(incomingContext(req.headers), () =>
    span("sample.dependency", {}, async () => ({ ok: true, algorithm: "synthetic-report-v1" })),
  ),
);
app.post("/internal/reports", async (req, reply) => {
  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success)
    return reply
      .code(400)
      .send({ error: "Invalid report submission", issues: parsed.error.issues });
  return context.with(incomingContext(req.headers), () =>
    span(
      "sample.accept",
      { run_id: parsed.data.runId, request_id: parsed.data.requestId },
      async () => {
        try {
          const value = await accept(db, parsed.data);
          return reply.code(value.reused ? 200 : 202).send(value);
        } catch (e) {
          return reply.code((e as any).statusCode || 500).send({
            error: (e as any).statusCode ? (e as Error).message : "Sample persistence unavailable",
          });
        }
      },
    ),
  );
});
app.addHook("onClose", async () => {
  await db.end();
  await shutdownTelemetry();
});
if (process.argv[1]?.endsWith("api.ts")) {
  process.once("SIGTERM", () => void app.close());
  process.once("SIGINT", () => void app.close());
  await app.listen({ port: config.samplePort, host: config.host });
}
