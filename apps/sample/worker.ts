import { context } from "@opentelemetry/api";
import { config, pool, sleep } from "../../packages/shared/db";
import { claim, commitOutput, acknowledge, fail } from "./jobs";
import {
  telemetry,
  span,
  shutdownTelemetry,
  outgoingHeaders,
  incomingContext,
} from "../../packages/shared/telemetry";
import { z } from "zod";
telemetry("replayforge-sample-worker");
const run = z.uuid().parse(process.argv[2]);
const db = pool(config.sample);
await db.query("SELECT 1");
if (process.send) process.send("ready");
let stopping = false;
process.on("SIGTERM", () => (stopping = true));
process.on("SIGINT", () => (stopping = true));
process.on("disconnect", () => (stopping = true));
while (!stopping) {
  const job = await claim(db, run);
  if (!job) {
    await sleep(60);
    continue;
  }
  const crashed = await context.with(
    incomingContext(JSON.parse(process.env.RF_PARENT_TRACE || "{}")),
    () =>
      span(
        "sample.worker.attempt",
        { run_id: run, request_id: job.request_id, attempt: job.attempts },
        async () => {
          const start = performance.now();
          let ok = false,
            err: null | string = null;
          try {
            const r = await fetch(config.dependency, {
              signal: AbortSignal.timeout(700),
              headers: outgoingHeaders(),
            });
            if (!r.ok) throw Error("Dependency HTTP " + r.status);
            await r.json();
            ok = true;
          } catch (e) {
            err =
              (e as Error).name === "TimeoutError"
                ? "Dependency timeout"
                : "Dependency connection interrupted";
          }
          await db.query(
            "INSERT INTO dependency_attempts(run_id,job_id,latency_ms,ok,error) VALUES($1,$2,$3,$4,$5)",
            [run, job.id, performance.now() - start, ok, err],
          );
          if (!ok) {
            await fail(db, job, err!);
            return;
          }
          const result = await commitOutput(db, job, {
            label: job.payload.label,
            score: job.payload.value * 2,
            algorithm: "synthetic-report-v1",
          });
          if (result.crash) {
            console.log(
              JSON.stringify({ run, request: job.request_id, kind: "controlled_exit", code: 73 }),
            );
            return true;
          }
          if (result.owned) await acknowledge(db, job);
          return false;
        },
      ),
  );
  if (crashed) {
    await shutdownTelemetry();
    process.exit(73);
  }
}
await db.end();
await shutdownTelemetry();
if (process.connected) process.disconnect();
