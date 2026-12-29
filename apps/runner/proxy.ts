import { config } from "../../packages/shared/db";
const name = "report-dependency";
async function request(path: string, method = "GET", body?: unknown) {
  const r = await fetch(config.proxyURL + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(process.env.TOXIPROXY_AUTH_TOKEN
        ? { Authorization: "Bearer " + process.env.TOXIPROXY_AUTH_TOKEN }
        : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(2500),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw Error("Toxiproxy " + method + " " + path + " returned " + r.status);
  const text = await r.text();
  return text ? JSON.parse(text) : true;
}
export async function proxyReady() {
  let p = await request("/proxies/" + name);
  if (!p)
    p = await request("/proxies", "POST", {
      name,
      listen: config.proxyListen,
      upstream: config.proxyUpstream,
      enabled: true,
    });
  if (
    !p ||
    !(
      p.listen === config.proxyListen ||
      (config.proxyListen === "0.0.0.0:4202" && p.listen === "[::]:4202")
    ) ||
    p.upstream !== config.proxyUpstream ||
    p.enabled === false
  )
    throw Error("Dedicated proxy has unexpected configuration; refusing to modify it.");
  return p;
}
export const toxicName = (id: string) => "rf-" + id;
export async function activate(
  id: string,
  fault: { type: "latency" | "connection"; latencyMs?: number },
) {
  const p = await proxyReady();
  if ((p.toxics || []).length)
    throw Error("Dedicated proxy contains an existing toxic; refusing to contaminate experiment.");
  const body = {
    name: toxicName(id),
    type: fault.type === "latency" ? "latency" : "timeout",
    stream: "downstream",
    toxicity: 1,
    attributes:
      fault.type === "latency" ? { latency: fault.latencyMs, jitter: 0 } : { timeout: 50 },
  };
  await request("/proxies/" + name + "/toxics", "POST", body);
  const actual = await request("/proxies/" + name + "/toxics/" + toxicName(id));
  if (!actual) throw Error("Toxic activation was not observed.");
  return actual;
}
export async function restore(id: string) {
  await proxyReady();
  await request("/proxies/" + name + "/toxics/" + toxicName(id), "DELETE");
  const p = await proxyReady();
  if ((p.toxics || []).some((x: any) => x.name === toxicName(id)))
    throw Error("Run-owned toxic still present");
}
export async function checkProxy() {
  return await request("/version");
}
export async function checkClean() {
  const p = await proxyReady();
  if ((p.toxics || []).length)
    throw Error("Dedicated proxy is not clean. Inspect unexpected toxics manually.");
  return p;
}
