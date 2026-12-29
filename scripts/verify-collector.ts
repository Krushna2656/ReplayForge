import { telemetry, span, shutdownTelemetry } from "../packages/shared/telemetry";
import { writeFile, mkdir } from "node:fs/promises";
const viewer = process.env.TRACE_VIEWER_URL || "http://127.0.0.1:16686";
if (!process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT)
  throw Error(
    "Set OTEL_EXPORTER_OTLP_TRACES_ENDPOINT to the running local collector's /v1/traces endpoint.",
  );
telemetry("replayforge-collector-check");
const traceId = await span(
  "collector.verification",
  { synthetic: true, verified: "local" },
  async (s) => s.spanContext().traceId,
);
await shutdownTelemetry();
for (let i = 0; i < 30; i++) {
  try {
    const res = await fetch(viewer + "/api/traces/" + traceId, {
      signal: AbortSignal.timeout(2000),
    });
    if (res.ok) {
      const data = await res.json();
      if (
        JSON.stringify(data).includes("collector.verification") &&
        JSON.stringify(data).includes(traceId)
      ) {
        await mkdir("evidence", { recursive: true });
        await writeFile(
          "evidence/telemetry-jaeger.json",
          JSON.stringify(
            { verification: "Actual Jaeger collector response", traceId, data },
            null,
            2,
          ),
        );
        console.log("PASS: Jaeger returned actual instrumented trace", traceId);
        process.exit(0);
      }
    }
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 250));
}
throw Error("Trace not observed in the configured Jaeger viewer.");
