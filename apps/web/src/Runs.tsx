import { useState } from "react";
import {
  ArrowRight,
  Play,
  Download,
  RotateCcw,
  Square,
  ArrowLeft,
  ShieldCheck,
  GitCompare,
} from "lucide-react";
import type { Run, ScenarioRow } from "./types";
import {
  Panel,
  Stat,
  Badge,
  Empty,
  Json,
  Notice,
  active,
  fmt,
  date,
  short,
  MetricBars,
  Loading,
} from "./components";
export function RunTable({ runs, onOpen }: { runs: Run[]; onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState("all");
  const filtered = runs.filter(
    (r) => filter === "all" || r.verdict === filter || r.status === filter,
  );
  return (
    <Panel
      title="Run history"
      subtitle="Persisted experiments, newest first"
      action={
        <select aria-label="Filter runs" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All states</option>
          {["running", "completed", "passed", "failed", "cancelled", "interrupted", "error"].map(
            (s) => (
              <option key={s}>{s}</option>
            ),
          )}
        </select>
      }
    >
      {!filtered.length ? (
        <Empty
          title="No matching runs"
          body="Start a controlled scenario to collect your first evidence."
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Experiment</th>
                <th>Worker</th>
                <th>Lifecycle</th>
                <th>Verdict</th>
                <th>Duplicates</th>
                <th>Started</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td>
                    <button className="table-link" onClick={() => onOpen(r.id)}>
                      {r.snapshot.name}
                    </button>
                    <small>#{short(r.id)}</small>
                  </td>
                  <td>
                    <span className={"mode " + r.snapshot.mode}>{r.snapshot.mode}</span>
                  </td>
                  <td>
                    <Badge value={r.status} />
                  </td>
                  <td>
                    <Badge value={r.verdict} />
                  </td>
                  <td>{r.accounting?.duplicateOutputs ?? "—"}</td>
                  <td className="muted">{date(r.started_at || r.created_at)}</td>
                  <td>
                    <button
                      className="icon-button"
                      aria-label={"Open " + r.snapshot.name + " " + short(r.id)}
                      onClick={() => onOpen(r.id)}
                    >
                      <ArrowRight size={17} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
export function Overview({
  runs,
  scenarios,
  onOpen,
  onStart,
  disabled,
  onScenarios,
}: {
  runs: Run[];
  scenarios: ScenarioRow[];
  onOpen: (id: string) => void;
  onStart: (id: string, mode: string) => void;
  disabled: boolean;
  onScenarios: () => void;
}) {
  const last = runs.find((r) => !!r.accounting);
  return (
    <>
      <section className="hero-card">
        <div className="hero-content">
          <span className="eyebrow">
            <span className="live-dot" /> CONTROLLED RESILIENCE LAB
          </span>
          <h1>
            Break it on purpose.
            <br />
            <span>Prove it recovers.</span>
          </h1>
          <p>
            Execute repeatable failures against a real sample worker, verify durable outputs
            independently, and compare evidence before and after a reliability fix.
          </p>
          <div className="button-row">
            <button
              className="primary"
              disabled={disabled || !scenarios.length}
              onClick={() => onStart("healthy", "fixed")}
            >
              <Play size={16} /> Run healthy baseline
            </button>
            <button className="secondary" onClick={onScenarios}>
              Explore scenarios <ArrowRight size={16} />
            </button>
          </div>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="visual-tag">SAMPLE LAB · ISOLATED</div>
          <div className="chain">
            <span>
              Request<small>sample API</small>
            </span>
            <i />
            <span>
              Queue<small>durable job</small>
            </span>
            <i />
            <span>
              Worker<small>lease + ledger</small>
            </span>
          </div>
          <div className="dependency-line">Worker → Toxiproxy → isolated dependency</div>
          <div className="ledger">
            <div>
              <ShieldCheck size={18} /> Independent verifier
            </div>
            <span>Persisted output → evidence → verdict</span>
          </div>
        </div>
      </section>
      <div className="stats-grid">
        <Stat name="Recorded runs" value={runs.length} detail="Recent persisted runs" />
        <Stat
          name="Correctness passed"
          value={runs.filter((r) => r.verdict === "passed").length}
          detail="Observed verdicts"
          accent
        />
        <Stat
          name="Detected failures"
          value={runs.filter((r) => r.verdict === "failed").length}
          detail="Intentional + actual assertion failures"
        />
        <Stat
          name="Latest observed duplicates"
          value={last?.accounting?.duplicateOutputs ?? "—"}
          detail={last ? "Cutoff · " + last.status : "Not yet measured"}
        />
      </div>
      <RunTable runs={runs} onOpen={onOpen} />
    </>
  );
}
export function RunDetail({
  run,
  onBack,
  onCancel,
  onRerun,
  onCompare,
}: {
  run: Run | null;
  onBack: () => void;
  onCancel: (id: string) => void;
  onRerun: (id: string, mode: string) => void;
  onCompare: (id: string) => void;
}) {
  if (!run) return <Loading />;
  const report = run.report,
    a = report?.accounting || run.progress,
    m = report?.metrics;
  const ev = [...(run.events || []), ...(run.sampleEvents || [])].sort(
    (a, b) => new Date(a.at).getTime() - new Date(b.at).getTime(),
  );
  return (
    <>
      <button className="link mb-3" onClick={onBack}>
        <ArrowLeft size={16} /> All runs
      </button>
      <div className="detail-header">
        <div>
          <div className="eyebrow">
            RUN #{short(run.id)} · SCENARIO V{run.scenario_version}
          </div>
          <h1>{run.snapshot.name}</h1>
          <div className="button-row">
            <span className={"mode " + run.snapshot.mode}>{run.snapshot.mode} worker</span>
            <Badge value={run.status} />
            <Badge value={run.verdict} />
          </div>
        </div>
        <div className="button-row">
          {active(run.status) ? (
            <button className="danger-button" onClick={() => onCancel(run.id)}>
              <Square size={14} /> Cancel
            </button>
          ) : (
            <>
              <button className="secondary" onClick={() => onRerun(run.id, run.snapshot.mode)}>
                <RotateCcw size={15} /> Rerun
              </button>
              {run.snapshot.mode === "buggy" && (
                <button className="primary" onClick={() => onRerun(run.id, "fixed")}>
                  <Play size={15} /> Rerun fixed
                </button>
              )}
              <button className="secondary" onClick={() => onCompare(run.id)}>
                <GitCompare size={15} /> Compare
              </button>
            </>
          )}
          {report && (
            <>
              <a className="secondary" href={"/api/runs/" + run.id + "/export?format=json"}>
                <Download size={15} /> JSON
              </a>
              <a className="secondary" href={"/api/runs/" + run.id + "/export?format=md"}>
                Report
              </a>
            </>
          )}
        </div>
      </div>
      {run.error && <Notice error>{run.error}</Notice>}
      {run.observationError && <Notice error>{run.observationError}</Notice>}
      {active(run.status) && (
        <Notice>
          Experiment in progress. Recorded events refresh automatically. No verdict is assumed
          before cleanup and independent verification.
        </Notice>
      )}
      <div className="stats-grid">
        <Stat name="Accepted" value={a?.accepted ?? "—"} detail="Durably stored logical jobs" />
        <Stat
          name="Completed"
          value={a?.completed ?? "—"}
          detail="Acknowledged operations"
          accent
        />
        <Stat
          name="Duplicate outputs"
          value={report?.accounting?.duplicateOutputs ?? "—"}
          detail="Independent database evidence"
        />
        <Stat
          name="Pending / failed"
          value={a ? a.pending + " / " + a.failed : "—"}
          detail="Observation cutoff accounting"
        />
      </div>
      <div className="detail-grid">
        <Panel title="Correctness assertions" subtitle="Independent persisted-state verifier">
          {report?.assertions?.length ? (
            report.assertions.map((x) => (
              <details className="assertion" key={x.id}>
                <summary>
                  <Badge value={x.passed ? "passed" : "failed"} />
                  <span>{x.label}</span>
                </summary>
                <Json value={x.evidence} />
              </details>
            ))
          ) : (
            <Empty
              title="Not evaluated"
              body="Assertions require a complete database observation."
            />
          )}
          {report && (
            <div className="cleanup">
              <Badge value={report.cleanup.ok ? "passed" : "failed"} />
              <span>Cleanup: {report.cleanup.detail}</span>
            </div>
          )}
        </Panel>
        <Panel
          title="Observed performance"
          subtitle="Actual samples, milliseconds; nearest-rank percentiles"
        >
          {m ? (
            <>
              <MetricBars label="HTTP submission latency" p50={m.httpP50} p95={m.httpP95} />
              <MetricBars label="Dependency latency" p50={m.dependencyP50} p95={m.dependencyP95} />
              <MetricBars
                label="Logical job completion"
                p50={m.completionP50}
                p95={m.completionP95}
              />
              <div className="mini-grid">
                <Stat
                  name="HTTP attempts"
                  value={m.httpAttempts}
                  detail={
                    fmt(m.httpErrorRate == null ? null : m.httpErrorRate * 100, "%") + " error rate"
                  }
                />
                <Stat
                  name="Recovery"
                  value={fmt(m.recoveryMs, " ms")}
                  detail={m.recoveryCriterion}
                />
                <Stat
                  name="Dependency errors"
                  value={m.dependencyErrors}
                  detail={m.dependencyAttempts + " dependency attempts"}
                />
                <Stat
                  name="Throughput"
                  value={fmt(m.throughput, "/s")}
                  detail={m.completedSamples + " observed completions"}
                />
              </div>
              <p className="muted small">{m.method}</p>
            </>
          ) : (
            <Empty
              title="No measured samples yet"
              body="Metrics arrive after observations are collected."
            />
          )}
        </Panel>
      </div>
      <Panel
        title="Execution timeline"
        subtitle="Actual control-plane and worker events · newest first"
        action={<span className="muted">{ev.length} recorded</span>}
      >
        {!ev.length ? (
          <Empty title="No events yet" body="Waiting for the runner." />
        ) : (
          <div className="timeline">
            {ev
              .slice()
              .reverse()
              .map((e, i) => (
                <details key={e.kind + e.id + i} className="timeline-row">
                  <summary>
                    <span
                      className={
                        "timeline-dot " + (/crash|error|fail|exit/.test(e.kind) ? "red" : "")
                      }
                    />
                    <time>{new Date(e.at).toLocaleTimeString()}</time>
                    <div>
                      <strong>{e.kind.replace(/_/g, " ")}</strong>
                      <p>{e.message}</p>
                    </div>
                    <span className="muted">{e.request_id || ""}</span>
                  </summary>
                  <Json
                    value={{
                      ...e.data,
                      traceId: e.trace_id,
                      spanId: e.span_id,
                      request: e.request_id,
                    }}
                  />
                </details>
              ))}
          </div>
        )}
      </Panel>
      <div className="detail-grid">
        <Panel title="Run configuration" subtitle="Immutable snapshot">
          <Json value={run.snapshot} />
        </Panel>
        <Panel title="Evidence records" subtitle="Raw persisted rows retained in report">
          {report?.observations ? (
            <>
              {["jobs", "outputs", "ledger", "attempts", "dependencyAttempts"].map((k) => (
                <details className="assertion" key={k}>
                  <summary>
                    {k} · {report.observations[k]?.length ?? 0} records
                  </summary>
                  <Json value={report.observations[k]} />
                </details>
              ))}
              <details className="assertion">
                <summary>Environment & cutoff</summary>
                <Json
                  value={{
                    environment: report.environment,
                    started: report.startedAt,
                    cutoff: report.cutoff,
                    faultObserved: report.faultObserved,
                  }}
                />
              </details>
            </>
          ) : (
            <Empty
              title="Evidence unavailable"
              body="Raw outcome records appear once the observation finishes."
            />
          )}
        </Panel>
      </div>
    </>
  );
}
