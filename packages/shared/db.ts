import pg from "pg";
import { trace, context } from "@opentelemetry/api";
const { Pool } = pg;
export const config = {
  control:
    process.env.CONTROL_DATABASE_URL ||
    "postgresql://rf_control:rf_control_dev@127.0.0.1:55432/replayforge_control",
  sample:
    process.env.SAMPLE_DATABASE_URL ||
    "postgresql://rf_sample:rf_sample_dev@127.0.0.1:55432/replayforge_sample",
  observer:
    process.env.OBSERVER_DATABASE_URL ||
    "postgresql://rf_observer:rf_observer_dev@127.0.0.1:55432/replayforge_sample",
  sampleURL: process.env.SAMPLE_URL || "http://127.0.0.1:4201",
  proxyURL: process.env.TOXIPROXY_URL || "http://127.0.0.1:8474",
  proxyListen: process.env.PROXY_LISTEN || "127.0.0.1:4202",
  proxyUpstream: process.env.PROXY_UPSTREAM || "127.0.0.1:4201",
  dependency: process.env.DEPENDENCY_URL || "http://127.0.0.1:4202/internal/dependency",
  apiPort: Number(process.env.API_PORT || 4200),
  samplePort: Number(process.env.SAMPLE_PORT || 4201),
  host: process.env.LAB_HOST || "127.0.0.1",
  leaseMs: 1200,
};
export function pool(url: string) {
  return new Pool({
    connectionString: url,
    max: 10,
    connectionTimeoutMillis: 3000,
    statement_timeout: 4000,
    idleTimeoutMillis: 10000,
  });
}
export async function tx<T>(db: pg.Pool, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const v = await fn(c);
    await c.query("COMMIT");
    return v;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
type Queryable = Pick<pg.Pool, "query"> | Pick<pg.PoolClient, "query">;
export function spanIds() {
  const s = trace.getSpan(context.active())?.spanContext();
  return s && s.traceId !== "00000000000000000000000000000000"
    ? [s.traceId, s.spanId]
    : [null, null];
}
export async function event(
  db: Queryable,
  run: string,
  kind: string,
  message: string,
  data: Record<string, unknown> = {},
) {
  const [tid, sid] = spanIds();
  await db.query(
    "INSERT INTO events(run_id,kind,message,data,trace_id,span_id) VALUES($1,$2,$3,$4,$5,$6)",
    [run, kind, message, data, tid, sid],
  );
  console.log(JSON.stringify({ run, kind, message, trace_id: tid, ...data }));
}
export async function sampleEvent(
  db: Queryable,
  run: string,
  job: string | null,
  request: string | null,
  kind: string,
  message: string,
  data: Record<string, unknown> = {},
) {
  const [tid, sid] = spanIds();
  await db.query(
    "INSERT INTO sample_events(run_id,job_id,request_id,kind,message,data,trace_id,span_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
    [run, job, request, kind, message, data, tid, sid],
  );
}
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
