import { CheckCircle2, AlertCircle, ExternalLink, Play, GitCompare, RefreshCw } from "lucide-react";
import type { Environment } from "./types";
import { Panel, Notice, Loading } from "./components";
export default function EnvironmentGuide({
  env,
  onRefresh,
  onRun,
  disabled,
  onCompare,
}: {
  env: Environment | null;
  onRefresh: () => void;
  onRun: (id: string, mode: string) => void;
  disabled: boolean;
  onCompare: () => void;
}) {
  return (
    <>
      <Panel
        title="Lab readiness"
        subtitle="Live service checks, not simulated statuses"
        action={
          <button className="secondary" onClick={onRefresh}>
            <RefreshCw size={16} /> Refresh
          </button>
        }
      >
        {env ? (
          <>
            {env.checks.map((c) => (
              <div className="health-row" key={c.name}>
                {c.ok ? <CheckCircle2 color="#43d6aa" /> : <AlertCircle color="#f58d7d" />}
                <div>
                  <strong>{c.name}</strong>
                  <small>{c.detail}</small>
                </div>
                <span className={c.ok ? "health-good" : "health-bad"}>
                  {c.ok ? "READY" : "BLOCKED"}
                </span>
              </div>
            ))}
            <Notice error={!env.ready}>
              {env.ready
                ? "Lab ready. One active experiment permitted."
                : "Start the required local services before running an experiment."}
            </Notice>
          </>
        ) : (
          <Loading />
        )}
      </Panel>
      <Panel title="Observability" subtitle="OpenTelemetry and correlated evidence">
        <p>{env?.telemetry.exporter || "Telemetry state unavailable"}</p>
        {env?.telemetry.viewer && (
          <a
            className="secondary"
            target="_blank"
            rel="noopener noreferrer"
            href={env.telemetry.viewer}
          >
            <ExternalLink size={15} /> Open trace viewer
          </a>
        )}
        <p className="muted small">
          Trace and span IDs recorded on instrumented events. Remote collection must be configured
          independently.
        </p>
      </Panel>
      <Panel
        title="The duplicate-operation demonstration"
        subtitle="A reproducible failure, then a transactionally idempotent fix"
      >
        <ol className="guide">
          <li>
            <b>Healthy baseline</b>
            <p>Verify the sample jobs map to actual persisted report outputs.</p>
            <button
              disabled={disabled}
              className="primary"
              onClick={() => onRun("healthy", "fixed")}
            >
              <Play size={15} /> Run healthy
            </button>
          </li>
          <li>
            <b>Crash the buggy worker</b>
            <p>
              Commit the designated output, consume the failpoint, and terminate before
              acknowledgement. The expired lease causes a retry and a duplicate.
            </p>
            <button
              disabled={disabled}
              className="danger-button"
              onClick={() => onRun("crash", "buggy")}
            >
              Run buggy crash
            </button>
          </li>
          <li>
            <b>Inspect evidence and rerun fixed</b>
            <p>
              The unique ledger key and atomic output transaction prevents a duplicate after the
              same crash. Open the buggy run and choose Rerun fixed to preserve its exact
              configuration.
            </p>
            <button disabled={disabled} className="primary" onClick={() => onRun("crash", "fixed")}>
              <Play size={15} /> Run fixed crash preset
            </button>
          </li>
          <li>
            <b>Compare the real reports</b>
            <p>Confirm matching configuration, output counts and correctness verdicts.</p>
            <button className="secondary" onClick={onCompare}>
              <GitCompare size={15} /> Compare runs
            </button>
          </li>
        </ol>
      </Panel>
    </>
  );
}
