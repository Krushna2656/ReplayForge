export function markdownReport(r: any) {
  const value = (x: unknown) => (x === null || x === undefined ? "Unavailable" : String(x));
  const format = (obj: Record<string, unknown> | null | undefined) =>
    obj
      ? Object.entries(obj)
          .map(
            ([key, val]) =>
              "| " + key + " | " + value(val).replace(/\|/g, "\\|").replace(/\n/g, " ") + " |",
          )
          .join("\n")
      : "| Observation | Unavailable |";
  const table = (obj: Record<string, unknown> | null | undefined) =>
    "| Measurement | Value |\n|---|---|\n" + format(obj);
  const json = (obj: unknown) => "```json\n" + JSON.stringify(obj, null, 2) + "\n```";
  return [
    "# ReplayForge experiment report",
    "",
    "**Run:** " + r.runId,
    "**Scenario:** " + (r.scenario?.name ?? "Unavailable"),
    "**Lifecycle:** " + r.lifecycle + "  **Verdict:** " + r.verdict,
    "**Observation cutoff:** " + value(r.cutoff),
    "**Fault observed:** " + value(r.faultObserved),
    "",
    "## Correctness assertions",
    ...(r.assertions?.length
      ? r.assertions.map((a: any) => "- **" + (a.passed ? "PASS" : "FAIL") + "** — " + a.label)
      : ["No conclusive assertion results."]),
    "",
    "## Accounting",
    table(r.accounting),
    "",
    "## Observed metrics",
    table(r.metrics),
    "",
    "## Cleanup",
    r.cleanup?.ok
      ? "**Verified restoration:** " + r.cleanup.detail
      : "**Unavailable or failed:** " + value(r.cleanup?.detail),
    "",
    "## Configuration",
    json(r.scenario),
    "",
    "## Observed environment",
    json(r.environment),
    "",
    "## Evidence appendix",
    "Machine-readable snapshot of persisted jobs, outputs, ledger, fault events, attempts and assertions. Incomplete observations are retained; this is one controlled experiment, not a production guarantee.",
    json(r),
  ].join("\n");
}
