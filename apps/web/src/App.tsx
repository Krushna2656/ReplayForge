import { useEffect, useState, useCallback } from "react";
import {
  Layers3,
  FlaskConical,
  GitCompare,
  Activity,
  Terminal,
  Menu,
  X,
  PanelTop,
  ArrowUpRight,
} from "lucide-react";
import { api } from "./api";
import type { Run, ScenarioRow, Environment } from "./types";
import { Notice, active, Empty, Loading } from "./components";
import { Overview, RunDetail, RunTable } from "./Runs";
import Scenarios from "./Scenarios";
import Compare from "./Compare";
import EnvironmentGuide from "./Environment";
const nav = [
  ["overview", "Overview", Layers3],
  ["scenarios", "Scenarios", FlaskConical],
  ["runs", "Run history", Activity],
  ["compare", "Compare", GitCompare],
  ["environment", "Environment / guide", Terminal],
] as const;
const route = () => location.hash.slice(1) || "overview";
export default function App() {
  const [page, setPage] = useState(route()),
    [runs, setRuns] = useState<Run[]>([]),
    [loaded, setLoaded] = useState(false),
    [scenarios, setScenarios] = useState<ScenarioRow[]>([]),
    [env, setEnv] = useState<Environment | null>(null),
    [detail, setDetail] = useState<Run | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [mobile, setMobile] = useState(false),
    [baseline, setBaseline] = useState(""),
    [edit, setEdit] = useState<ScenarioRow | null>(null);
  const navigate = (to: string) => {
    location.hash = to;
    setPage(to);
    setMobile(false);
    setError("");
  };
  useEffect(() => {
    const on = () => setPage(route());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const refresh = useCallback(async () => {
    try {
      const [r, s, e] = await Promise.all([api.runs(), api.scenarios(), api.environment()]);
      setRuns(r);
      setScenarios(s);
      setEnv(e);
      setLoaded(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 1500);
    return () => clearInterval(timer);
  }, [refresh]);
  useEffect(() => {
    if (!page.startsWith("run/")) return;
    let alive = true;
    const id = page.slice(4);
    setDetail(null);
    async function tick() {
      try {
        const r = await api.run(id);
        if (alive) setDetail(r);
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    }
    tick();
    const t = setInterval(tick, 1000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [page]);
  async function start(id: string, mode: string) {
    setBusy(true);
    try {
      const r = await api.start(id, mode);
      await refresh();
      navigate("run/" + r.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function rerun(id: string, mode: string) {
    setBusy(true);
    try {
      const r = await api.rerun(id, mode);
      await refresh();
      navigate("run/" + r.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function cancel(id: string) {
    try {
      await api.cancel(id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const running = runs.some((r) => active(r.status)),
    disabled = busy || running || !env?.ready,
    heading = page.startsWith("run/")
      ? "Run detail"
      : nav.find((n) => n[0] === page)?.[1] || "Overview";
  return (
    <div className="app">
      <aside className={"sidebar " + (mobile ? "visible" : "")}>
        <a href="#overview" className="brand" onClick={() => navigate("overview")}>
          <span className="brand-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <path
                d="M5 3h8a5 5 0 010 10H9l7 8M5 3v18M9 8h4m4-4 2-2m1 7h3"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <div>
            Replay<span>Forge</span>
            <small>RELIABILITY WORKBENCH</small>
          </div>
        </a>
        <div className="lab-pill">
          <span className="live-dot" />
          <div>
            <b>report-lab</b>
            <small>Isolated local sandbox</small>
          </div>
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {nav.map(([key, label, Icon]) => (
            <button
              key={key}
              className={
                page === key || (key === "runs" && page.startsWith("run/")) ? "selected" : ""
              }
              onClick={() => navigate(key)}
            >
              <Icon size={19} />
              {label}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="scope">
            <span className="live-dot" /> Local development
            <small>No production targets. Synthetic data only.</small>
          </div>
          <div className="side-foot">
            <Terminal size={15} /> ReplayForge <span>v1.0</span>
          </div>
        </div>
      </aside>
      {mobile && (
        <button className="scrim" aria-label="Close menu" onClick={() => setMobile(false)} />
      )}
      <main>
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobile-menu icon-button"
              aria-label="Open menu"
              onClick={() => setMobile(true)}
            >
              <Menu />
            </button>
            <PanelTop size={17} />
            <span>Workspace</span>
            <span>/</span>
            <b>{heading}</b>
          </div>
          <div className="top-state">
            <span className={"live-dot " + (!env?.ready ? "offline" : "")} />
            {env?.ready ? (running ? "Experiment active" : "Lab ready") : "Lab not ready"}
            <button
              className="icon-button"
              aria-label="Open environment"
              onClick={() => navigate("environment")}
            >
              <ArrowUpRight size={16} />
            </button>
          </div>
        </header>
        <div className="page">
          {error && (
            <div className="error-wrap">
              <Notice error>{error}</Notice>
              <button
                className="icon-button"
                onClick={() => setError("")}
                aria-label="Dismiss error"
              >
                <X size={16} />
              </button>
            </div>
          )}
          {!loaded ? (
            error ? (
              <Empty
                title="Lab data unavailable"
                body="No results will be implied until the actual control API responds."
                action={
                  <button className="secondary" onClick={refresh}>
                    Retry readiness
                  </button>
                }
              />
            ) : (
              <Loading />
            )
          ) : page === "overview" ? (
            <Overview
              runs={runs}
              scenarios={scenarios}
              onOpen={(id) => navigate("run/" + id)}
              onStart={start}
              disabled={disabled}
              onScenarios={() => navigate("scenarios")}
            />
          ) : page === "scenarios" ? (
            <Scenarios
              rows={scenarios}
              onRun={start}
              onRefresh={refresh}
              disabled={disabled}
              edit={edit}
              setEdit={setEdit}
            />
          ) : page === "runs" ? (
            <RunTable runs={runs} onOpen={(id) => navigate("run/" + id)} />
          ) : page.startsWith("run/") ? (
            <RunDetail
              run={detail}
              onBack={() => navigate("runs")}
              onCancel={cancel}
              onRerun={rerun}
              onCompare={(id) => {
                setBaseline(id);
                navigate("compare");
              }}
            />
          ) : page === "compare" ? (
            <Compare key={baseline} runs={runs} initial={baseline} />
          ) : (
            <EnvironmentGuide
              env={env}
              onRefresh={refresh}
              onRun={start}
              disabled={disabled}
              onCompare={() => navigate("compare")}
            />
          )}
        </div>
        <footer>
          REPLAYFORGE / LOCAL LAB <span>Observed evidence, not simulated results.</span>
        </footer>
      </main>
    </div>
  );
}
