import type { Run, Scenario, ScenarioRow, Environment, Comparison } from "./types";
async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch("/api" + path, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || "Lab request failed (" + r.status + ")");
  return data;
}
export const api = {
  runs: () => request<Run[]>("/runs"),
  run: (id: string) => request<Run>("/runs/" + id),
  scenarios: () => request<ScenarioRow[]>("/scenarios"),
  environment: () => request<Environment>("/environment"),
  start: (scenarioId: string, mode?: string) => request<Run>("/runs", "POST", { scenarioId, mode }),
  rerun: (id: string, mode?: string) => request<Run>("/runs/" + id + "/rerun", "POST", { mode }),
  cancel: (id: string) => request<{ ok: boolean }>("/runs/" + id + "/cancel", "POST", {}),
  save: (id: string | null, version: number, definition: Scenario) =>
    id
      ? request<ScenarioRow>("/scenarios/" + id, "PUT", { version, definition })
      : request<ScenarioRow>("/scenarios", "POST", definition),
  compare: (baseline: string, candidate: string) =>
    request<Comparison>(
      "/compare?baseline=" +
        encodeURIComponent(baseline) +
        "&candidate=" +
        encodeURIComponent(candidate),
    ),
};
