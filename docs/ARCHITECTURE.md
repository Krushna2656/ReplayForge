# Architecture

## Boundary

```text
Browser (React) -> Vite local proxy -> Fastify control API -> control PostgreSQL
                                     Runner <- queued immutable run
                                     Runner -> sample HTTP API -> sample PostgreSQL
                                     Supervisor -> scoped worker -> Toxiproxy -> sample dependency
                                     Read-only verifier -> sample PostgreSQL
                                     Runner -> persisted report / events -> control PostgreSQL
```

One physical PostgreSQL server hosts two independent databases. Control role owns control tables, sample role owns sample tables, observer can only SELECT sample records. Sample fault never targets control or SQL connections. The dependency is a tiny synthetic HTTP service so network faults affect only worker processing, not durable admission. No arbitrary targets or shell parameters; worker entry point and proxy name are hard-coded.

## Lifecycle

Scenario edits increment version and store history. Start copies definition/version into runs. A PostgreSQL partial unique index enforces a single active run. A DB advisory session lock enforces a singleton runner. Runner claims queued rows transactionally, records heartbeat, supervises a child process, polls status/cancel, records fault schedule and observed state, observes until settled/deadline, stops worker and restores run-owned toxic even on error. Stale active rows on restart are interrupted, never passed; restoration retried when the proxy is reachable. Worker IPC disconnect stops an orphan when runner dies. Browser simply polls persisted state; reload/reconnection does not create runs.

## Durable sample

Admission INSERT ON CONFLICT keyed by run + request ID, verifies canonical validated payload hash. Distinct keys can carry the same payload without merging. Claimed job holds random lease ID and DB-based expiry; expired leases retried with bounded attempts. Atomic write transaction verifies current lease and locks job, optionally claims unique operation ledger, inserts output and consumes designated failpoint. In buggy mode no ledger, so commit and acknowledge are separate without deduplicating. In fixed mode ledger+output commit atomically, then separate conditional acknowledgement. Retried operation recognizes committed ledger claim and skips insertion. This guarantee covers persisted database records only; no external side effects.

## Evidence and statistics

Independent observer uses repeatable-read read-only snapshot, reads actual jobs, outputs, ledger, dependency attempts and sample events. Control attempts/events read separately after worker stops; no distributed transactional snapshot is claimed. Assertions verify admission and state totals, uniqueness, completed job outputs, orphan and failure/ledger consistency. All planned requests, HTTP retry/rejection counts, pending and terminal failure counts are reported separately. Successful verdict requires complete evidence, observed fault (when scheduled), cleanup and no unaccepted/pending/failed fixture work. A completed intentional defect can correctly have failed verdict. Cancelled/interrupted/error runs unavailable. Latencies use performance.now; nearest rank p50/p95; throughput observed unique completed jobs divided by wall-clock observation window. Recovery defined by first observed successful dependency response after restore or designated acknowledgement after worker exit, otherwise unavailable. A comparison is compatible only when workload, seed, fault, observation and assertion settings match; mode and environment are disclosed.

## Observability

OpenTelemetry SDK 3 TracerProvider with AsyncLocalStorage context creates real control, runner and sample spans. Persisted events receive real trace/span IDs in active span context. Local console export is default; optional OTLP remote endpoint. Correlation uses durable run IDs, job IDs, request IDs; no credentials in logs.
