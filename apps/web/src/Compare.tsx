import { useEffect, useState } from "react";
import { GitCompare, ArrowRight } from "lucide-react";
import type { Run, Comparison } from "./types";
import { api } from "./api";
import { Panel, Notice, Empty, Badge, Json, fmt, short } from "./components";
export default function Compare({ runs, initial }: { runs: Run[]; initial: string }) {
  const [baseline, setB] = useState(
      initial || runs.find((r) => r.snapshot.mode === "buggy")?.id || "",
    ),
    [candidate, setC] = useState(
      runs.find((r) => r.snapshot.mode === "fixed" && r.snapshot.fault.type === "crash")?.id || "",
    ),
    [data, setData] = useState<Comparison | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function load() {
    if (!baseline || !candidate || baseline === candidate) return;
    setBusy(true);
    try {
      setData(await api.compare(baseline, candidate));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (baseline && candidate && baseline !== candidate) load();
  }, []);
  return (
    <>
      <Panel
        title="Before / after comparison"
        subtitle="Match the workload, seed and fault; change the worker implementation."
      >
        <div className="compare-select">
          <label>
            Baseline run
            <select value={baseline} onChange={(e) => setB(e.target.value)}>
              <option value="">Select baseline</option>
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.snapshot.name} · {r.snapshot.mode} · #{short(r.id)}
                </option>
              ))}
            </select>
          </label>
          <ArrowRight size={24} />
          <label>
            Candidate run
            <select value={candidate} onChange={(e) => setC(e.target.value)}>
              <option value="">Select candidate</option>
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.snapshot.name} · {r.snapshot.mode} · #{short(r.id)}
                </option>
              ))}
            </select>
          </label>
          <button
            className="primary"
            disabled={busy || !baseline || !candidate || baseline === candidate}
            onClick={load}
          >
            <GitCompare size={16} /> Compare
          </button>
        </div>
        {error && <Notice error>{error}</Notice>}
      </Panel>
      {!data ? (
        <Empty
          title="Choose two experiments"
          body="Results are read from actual persisted reports."
        />
      ) : (
        <>
          <Notice error={!data.compatible}>
            {data.compatible
              ? "Compatible scenario configuration. Single-run measurements are illustrative, not a general performance claim."
              : "Incompatible scenario definitions. Performance deltas suppressed."}
          </Notice>
          <div className="compare-cards">
            {[
              ["Baseline", data.baseline],
              ["Candidate", data.candidate],
            ].map(([label, r]) => {
              const run = r as Run;
              return (
                <Panel
                  key={String(label)}
                  title={String(label)}
                  subtitle={run.snapshot.name + " · " + run.snapshot.mode}
                >
                  <div className="button-row">
                    <Badge value={run.verdict} />
                    <Badge value={run.status} />
                  </div>
                  <div
                    className={
                      "compare-number " +
                      ((run.report?.accounting?.duplicateOutputs || 0) > 0 ? "has-duplicates" : "")
                    }
                  >
                    <strong>{run.report?.accounting?.duplicateOutputs ?? "—"}</strong>
                    <span>duplicate persisted outputs</span>
                  </div>
                  {run.report?.assertions?.map((a) => (
                    <div key={a.id} className="compare-assert">
                      <Badge value={a.passed ? "passed" : "failed"} />
                      {a.label}
                    </div>
                  ))}
                </Panel>
              );
            })}
          </div>
          <Panel
            title="Observed metric differences"
            subtitle="Candidate minus baseline; unavailable where observations are missing"
          >
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Measurement</th>
                    <th>Baseline</th>
                    <th>Candidate</th>
                    <th>Δ</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ["completionP95", "Completion p95", " ms"],
                    ["httpP95", "HTTP p95", " ms"],
                    ["throughput", "Completed / second", "/s"],
                    ["recoveryMs", "Recovery", " ms"],
                  ].map(([k, label, u]) => (
                    <tr key={k}>
                      <td>{label}</td>
                      <td>{fmt((data.baseline.report?.metrics as any)?.[k], u)}</td>
                      <td>{fmt((data.candidate.report?.metrics as any)?.[k], u)}</td>
                      <td>{fmt(data.deltas[k], u)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Configuration and environment differences">
            <Json value={data.diffs} />
          </Panel>
        </>
      )}
    </>
  );
}
