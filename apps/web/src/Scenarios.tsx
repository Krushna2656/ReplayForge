import { useState } from "react";
import { Activity, Timer, Unplug, Skull, Plus, Play, Save, FileJson } from "lucide-react";
import type { Scenario, ScenarioRow } from "./types";
import { Panel, Notice } from "./components";
import { api } from "./api";
const icons = { none: Activity, latency: Timer, connection: Unplug, crash: Skull };
const initial: Scenario = {
  name: "Custom scenario",
  description: "A controlled report-lab experiment.",
  target: "report-lab",
  mode: "fixed",
  workload: { size: 20, concurrency: 2, seed: 42 },
  fault: { type: "none" },
  observationMs: 30000,
  assertions: ["accounting", "unique-output", "completed-output", "job-output-consistency"],
};
export function ScenarioCards({
  rows,
  onRun,
  onEdit,
  disabled,
}: {
  rows: ScenarioRow[];
  onRun: (id: string, mode: string) => void;
  onEdit: (r: ScenarioRow) => void;
  disabled: boolean;
}) {
  return (
    <div className="scenario-grid">
      {rows.map((row) => {
        const s = row.definition,
          I = icons[s.fault.type];
        return (
          <article className="scenario-card" key={row.id}>
            <div className="scenario-top">
              <span className="glyph">
                <I size={21} />
              </span>
              <span className="version">
                V{row.version} · {s.fault.type}
              </span>
            </div>
            <h3>{s.name}</h3>
            <p>{s.description}</p>
            <div className="scenario-meta">
              <span>{s.workload.size} jobs</span>
              <span>{s.workload.concurrency} concurrent</span>
              <span>{s.observationMs / 1000}s max</span>
            </div>
            <div className="scenario-actions">
              <button className="secondary" onClick={() => onEdit(row)}>
                Edit
              </button>
              <button className="primary" disabled={disabled} onClick={() => onRun(row.id, s.mode)}>
                <Play size={14} /> Run {s.mode}
              </button>
              {s.fault.type === "crash" && (
                <button
                  className={s.mode === "fixed" ? "danger-button" : "secondary"}
                  disabled={disabled}
                  onClick={() => onRun(row.id, s.mode === "fixed" ? "buggy" : "fixed")}
                >
                  Run {s.mode === "fixed" ? "buggy" : "fixed"}
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
export default function Scenarios({
  rows,
  onRun,
  onRefresh,
  disabled,
  edit,
  setEdit,
}: {
  rows: ScenarioRow[];
  onRun: (id: string, mode: string) => void;
  onRefresh: () => Promise<void>;
  disabled: boolean;
  edit: ScenarioRow | null;
  setEdit: (s: ScenarioRow | null) => void;
}) {
  const [draft, setDraft] = useState<Scenario>(edit?.definition || initial),
    [editingId, setId] = useState(edit?.id || ""),
    [version, setVersion] = useState(edit?.version || 0),
    [showForm, setShow] = useState(!!edit),
    [jsonMode, setJsonMode] = useState(false),
    [json, setJson] = useState(""),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  function open(r: ScenarioRow | null) {
    setEdit(r);
    setId(r?.id || "");
    setVersion(r?.version || 0);
    setDraft(r?.definition || structuredClone(initial));
    setShow(true);
    setError("");
    setJsonMode(false);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const value = jsonMode ? JSON.parse(json) : draft;
      const r = await api.save(editingId || null, version, value);
      await onRefresh();
      open(r);
      setShow(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <div className="section-title">
        <div>
          <h2>Scenario library</h2>
          <p>Save immutable versions. Each run captures the selected configuration.</p>
        </div>
        <button className="primary" onClick={() => open(null)}>
          <Plus size={16} /> New scenario
        </button>
      </div>
      <ScenarioCards rows={rows} onRun={onRun} onEdit={open} disabled={disabled} />
      {showForm && (
        <Panel
          title={editingId ? "Edit scenario" : "New scenario"}
          subtitle="Bounded, local synthetic workload. No external targets."
          action={
            <button
              className="secondary"
              onClick={() => {
                if (!jsonMode) {
                  setJson(JSON.stringify(draft, null, 2));
                  setJsonMode(true);
                } else {
                  try {
                    setDraft(JSON.parse(json));
                    setJsonMode(false);
                    setError("");
                  } catch {
                    setError("Invalid JSON");
                  }
                }
              }}
            >
              <FileJson size={16} />
              {jsonMode ? "Form view" : "JSON view"}
            </button>
          }
        >
          <form onSubmit={save}>
            {error && <Notice error>{error}</Notice>}
            {jsonMode ? (
              <textarea
                className="json-editor"
                aria-label="Scenario JSON"
                value={json}
                onChange={(e) => setJson(e.target.value)}
              />
            ) : (
              <div className="form-grid">
                <label>
                  Scenario name
                  <input
                    required
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </label>
                <label>
                  Target
                  <input readOnly value={draft.target} />
                </label>
                <label className="span-all">
                  Description
                  <textarea
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  />
                </label>
                <label>
                  Worker mode
                  <select
                    value={draft.mode}
                    onChange={(e) =>
                      setDraft({ ...draft, mode: e.target.value as Scenario["mode"] })
                    }
                  >
                    <option>fixed</option>
                    <option>buggy</option>
                  </select>
                </label>
                <label>
                  Fault
                  <select
                    value={draft.fault.type}
                    onChange={(e) => {
                      const f = e.target.value;
                      setDraft({
                        ...draft,
                        fault:
                          f === "latency"
                            ? { type: "latency", latencyMs: 350, durationMs: 1500 }
                            : f === "connection"
                              ? { type: "connection", durationMs: 1250 }
                              : f === "crash"
                                ? { type: "crash", requestIndex: 0 }
                                : { type: "none" },
                      });
                    }}
                  >
                    <option value="none">Healthy</option>
                    <option value="latency">Dependency latency</option>
                    <option value="connection">Connection interruption</option>
                    <option value="crash">Crash after commit</option>
                  </select>
                </label>
                {(["size", "concurrency", "seed"] as const).map((k) => (
                  <label key={k}>
                    {k}
                    <input
                      type="number"
                      required
                      min={k === "seed" ? 0 : 1}
                      max={k === "size" ? 200 : k === "concurrency" ? 10 : 2147483647}
                      value={draft.workload[k]}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          workload: { ...draft.workload, [k]: Number(e.target.value) },
                        })
                      }
                    />
                  </label>
                ))}
                <label>
                  Observation limit (ms)
                  <input
                    type="number"
                    min="2000"
                    max="45000"
                    value={draft.observationMs}
                    onChange={(e) => setDraft({ ...draft, observationMs: Number(e.target.value) })}
                  />
                </label>
                {draft.fault.type === "latency" && (
                  <label>
                    Latency (ms)
                    <input
                      type="number"
                      min="50"
                      max="900"
                      value={draft.fault.latencyMs}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          fault: {
                            ...(draft.fault as Extract<Scenario["fault"], { type: "latency" }>),
                            latencyMs: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </label>
                )}
                {"durationMs" in draft.fault && (
                  <label>
                    Fault duration (ms)
                    <input
                      type="number"
                      min="100"
                      max="5000"
                      value={draft.fault.durationMs}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          fault: {
                            ...(draft.fault as Extract<
                              Scenario["fault"],
                              { type: "latency" | "connection" }
                            >),
                            durationMs: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </label>
                )}
                {draft.fault.type === "crash" && (
                  <label>
                    Designated request index (0-based)
                    <input
                      type="number"
                      min="0"
                      max={draft.workload.size - 1}
                      value={draft.fault.requestIndex}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          fault: { type: "crash", requestIndex: Number(e.target.value) },
                        })
                      }
                    />
                  </label>
                )}
                <div className="span-all muted">
                  Assertions always enabled: durable accounting, unique outputs, completed output
                  and consistency.
                </div>
              </div>
            )}
            <div className="button-row mt-4">
              <button type="button" className="secondary" onClick={() => setShow(false)}>
                Cancel
              </button>
              <button className="primary" disabled={saving}>
                <Save size={16} />
                {saving ? "Saving…" : "Save version"}
              </button>
            </div>
          </form>
        </Panel>
      )}
    </>
  );
}
