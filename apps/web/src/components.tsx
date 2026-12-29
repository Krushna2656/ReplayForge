import {
  CheckCircle2,
  AlertCircle,
  Clock3,
  Activity,
  Shield,
  FlaskConical,
  LoaderCircle,
  ChevronRight,
} from "lucide-react";
import type { ReactNode } from "react";
export const active = (s: string) => ["queued", "running", "cancelling"].includes(s);
export const fmt = (v: number | null | undefined, unit = "") =>
  v == null ? "—" : Number(v.toFixed(2)).toLocaleString() + unit;
export const date = (s: string | null | undefined) => (s ? new Date(s).toLocaleString() : "—");
export const short = (id: string) => id.slice(0, 8).toUpperCase();
export function Badge({ value }: { value: string }) {
  const c = ["passed", "completed", "ready"].includes(value)
    ? "success"
    : ["failed", "error", "interrupted", "blocked"].includes(value)
      ? "danger"
      : active(value)
        ? "active"
        : "neutral";
  const I =
    c === "success"
      ? CheckCircle2
      : c === "danger"
        ? AlertCircle
        : c === "active"
          ? Activity
          : Clock3;
  return (
    <span className={"badge " + c}>
      <I size={13} />
      {value.replace(/_/g, " ")}
    </span>
  );
}
export function Panel({
  children,
  title,
  subtitle,
  action,
  className = "",
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={"panel " + className}>
      {title && (
        <div className="panel-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function Stat({
  name,
  value,
  detail,
  accent = false,
}: {
  name: string;
  value: ReactNode;
  detail: string;
  accent?: boolean;
}) {
  return (
    <div className={"stat " + (accent ? "accent" : "")}>
      <small>{name}</small>
      <strong>{value}</strong>
      <span>{detail}</span>
    </div>
  );
}
export function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <FlaskConical />
      </div>
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  );
}
export function Loading() {
  return (
    <div className="loading">
      <LoaderCircle className="spin" size={20} /> Reading lab evidence…
    </div>
  );
}
export function Json({ value }: { value: unknown }) {
  return <pre className="json">{JSON.stringify(value, null, 2)}</pre>;
}
export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <div role={error ? "alert" : "status"} className={"notice " + (error ? "error" : "")}>
      <span>{error ? <AlertCircle size={18} /> : <Shield size={18} />}</span>
      <div>{children}</div>
    </div>
  );
}
export function MetricBars({
  p50,
  p95,
  label,
}: {
  p50: number | null;
  p95: number | null;
  label: string;
}) {
  const max = Math.max(p50 || 0, p95 || 0, 1);
  return (
    <div className="metric-chart">
      <h4>{label}</h4>
      {[
        ["p50", p50],
        ["p95", p95],
      ].map(([s, n]) => (
        <div key={String(s)} className="bar-row">
          <span>{s}</span>
          <div className="track">
            <i style={{ width: n == null ? "0%" : Math.max(1, (Number(n) / max) * 100) + "%" }} />
          </div>
          <b>{fmt(n as number | null, " ms")}</b>
        </div>
      ))}
    </div>
  );
}
export function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button className="link" onClick={onClick}>
      {children}
      <ChevronRight size={15} />
    </button>
  );
}
