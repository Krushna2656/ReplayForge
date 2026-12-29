# Interview walkthrough (about 90 seconds)

**Problem:** A durable queue can retry a job after a worker crashes. If an output was already committed but the acknowledgement was not, a naïve worker may repeat an effect.

**Design:** ReplayForge separates the control API from the test service, persists each run snapshot, injects faults only through a predefined local Toxiproxy path and uses a read-only observer to verify durable records. PostgreSQL leases and a singleton runner keep experiment boundaries explicit.

**Failure:** Run the buggy mode with a one-shot, persisted post-commit crash barrier. The worker really exits with code 73. A supervisor starts a new process; the expired lease is recovered. The verifier catches two outputs for the designated logical operation. The completed experiment has a failed correctness verdict; the detector worked.

**Fix:** The worker claims a unique operation ledger key and inserts the output in the same transaction. The retry sees the existing committed operation and acknowledges without another output.

**Evidence:** A real 20-request experiment produced 21 persisted outputs in buggy mode (one duplicate) and 20 in fixed mode (zero duplicates) with all 20 jobs completed in each mode. The comparison retains observations, assertion evidence, traces, cleanup and the immutable matching workload. This proves the specific controlled scenario, not universal exactly-once behavior or production performance.

## Resume bullet ideas

- Built an AI-assisted TypeScript/PostgreSQL reliability workbench with scenario versioning, real Toxiproxy fault injection, durable leases and read-only invariant verification.
- Demonstrated a real post-commit worker crash with 20 logical jobs: identified one duplicate persisted output in the buggy mode and verified zero after an atomic idempotency-ledger fix.
- Validated workflow behavior using Vitest, Playwright, structured OpenTelemetry spans, actual reports and a reproducible local stack.

Only use a bullet after personally reproducing the demo and understanding the source. Be honest about AI-assisted development and your own testing or implementation contributions. Do not present the tool as production-ready or claim broad reliability guarantees.
