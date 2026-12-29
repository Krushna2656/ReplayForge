import { trace, context, propagation, SpanStatusCode, type Span } from "@opentelemetry/api";
import {
  TracerProvider,
  SimpleSpanProcessor,
  type ReadableSpan,
  type SpanExporter,
} from "@opentelemetry/sdk-trace";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  CompositePropagator,
  W3CBaggagePropagator,
  W3CTraceContextPropagator,
} from "@opentelemetry/core";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
class LocalExporter implements SpanExporter {
  export(spans: ReadableSpan[], done: Parameters<SpanExporter["export"]>[1]) {
    for (const span of spans)
      console.log(
        JSON.stringify({
          kind: "otel_span",
          name: span.name,
          traceId: span.spanContext().traceId,
          spanId: span.spanContext().spanId,
          durationMs: span.duration[0] * 1000 + span.duration[1] / 1e6,
          status: span.status.code,
          attributes: span.attributes,
        }),
      );
    done({ code: 0 });
  }
  async shutdown() {}
}
let provider: TracerProvider | undefined;
export function telemetry(service = "replayforge") {
  if (provider) return;
  const endpoint = process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT;
  const exporter = endpoint ? new OTLPTraceExporter({ url: endpoint }) : new LocalExporter();
  provider = new TracerProvider({
    resource: resourceFromAttributes({ "service.name": service, "service.version": "1.0.0" }),
    spanProcessors: [new SimpleSpanProcessor({ exporter })],
  });
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  propagation.setGlobalPropagator(
    new CompositePropagator({
      propagators: [new W3CTraceContextPropagator(), new W3CBaggagePropagator()],
    }),
  );
  trace.setGlobalTracerProvider(provider);
}
export async function shutdownTelemetry() {
  if (provider)
    await Promise.race([
      provider.shutdown().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 500).unref()),
    ]);
}
export function outgoingHeaders() {
  const headers: Record<string, string> = {};
  propagation.inject(context.active(), headers);
  return headers;
}
export function incomingContext(headers: Record<string, unknown>) {
  return propagation.extract(context.active(), headers);
}
export async function span<T>(
  name: string,
  attrs: Record<string, string | number | boolean>,
  fn: (s: Span) => Promise<T>,
) {
  return trace.getTracer("replayforge").startActiveSpan(name, { attributes: attrs }, async (s) => {
    try {
      return await fn(s);
    } catch (e) {
      s.recordException(e as Error);
      s.setStatus({ code: SpanStatusCode.ERROR });
      throw e;
    } finally {
      s.end();
    }
  });
}
