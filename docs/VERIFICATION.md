# Verification record

**Status: implemented and tested against actual local PostgreSQL, Toxiproxy, Chromium and Jaeger.** No mock provider or fake dashboard data was used. The cloud computer was selected because no configured user desktop/Codex checkout was connected.

## Executed checks

| Command / check                     | Actual result                                                                     |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`    | Passed; seven workspace projects, exact manifests and committed lockfile          |
| `pnpm format:check`                 | Passed                                                                            |
| `pnpm lint`                         | Passed                                                                            |
| `pnpm check`                        | Passed TypeScript                                                                 |
| `pnpm test`                         | 5/5 unit tests passed                                                             |
| `pnpm build`                        | Production Vite build passed                                                      |
| `pnpm lab --verify` (real services) | 8/8 integration tests and 1/1 browser workflow passed                             |
| `pnpm test:telemetry`               | Passed native Jaeger collector query                                              |
| Actual experiment trace query       | Passed; runner, sample admission, worker and dependency spans found in same trace |
| Compose YAML syntax                 | Parsed successfully, eight services                                               |
| `docker compose up --build`         | Not executed: Docker CLI/daemon absent on available cloud machine                 |
| GitHub Actions remote run           | Workflow provided, not triggered remotely                                         |

The intentional buggy run's correctness verdict is **failed**, which is the expected positive detection and does not make the test suite red.

## Actual execution environment

Node 24.24.0 (LTS), pnpm 11.25.0, PostgreSQL 17.12 (native embedded-postgres distribution), Toxiproxy 2.12.0 official Linux binary, Chromium through Playwright, OpenTelemetry JS SDK 3.2, real native Jaeger 2.23.0. Node and PostgreSQL services bind to loopback for native execution. Dependency fault uses actual Toxiproxy TCP path. These are local development observations, not baseline performance claims.

## Final integration-run evidence

Default scenario: 20 requests, concurrency 2, seed 42, 30,000 ms maximum observation. The interruption verification used 50 requests, concurrency 2, connection fault duration 5,000 ms. Test cancellation and interruption preserve partial work. Counts below are calculated from the saved JSON files, not invented.

| Evidence file | Lifecycle   | Verdict     | Accepted | Completed | Outputs | Extra outputs | Pending | Dependency errors | Dependency p95 (ms) | Recovery (ms) | Cleanup |
| ------------- | ----------- | ----------- | -------: | --------: | ------: | ------------: | ------: | ----------------: | ------------------: | ------------: | ------- |
| healthy       | completed   | passed      |       20 |        20 |      20 |             0 |       0 |                 0 |                22.6 |   Unavailable | Yes     |
| buggy-crash   | completed   | failed      |       20 |        20 |      21 |             1 |       0 |                 0 |                35.4 |          1112 | Yes     |
| fixed-crash   | completed   | passed      |       20 |        20 |      20 |             0 |       0 |                 0 |                29.2 |          1304 | Yes     |
| latency       | completed   | passed      |       20 |        20 |      20 |             0 |       0 |                 0 |               358.4 |             0 | Yes     |
| connection    | completed   | passed      |       20 |        20 |      20 |             0 |       0 |                15 |                73.1 |            40 | Yes     |
| cancelled     | cancelled   | unavailable |       20 |         1 |       1 |             0 |      19 |                 0 |               374.5 |   Unavailable | Yes     |
| interrupted   | interrupted | unavailable |        6 |         0 |       0 |             0 |       6 |                 1 |                91.7 |   Unavailable | Yes     |

The buggy/fixed runs used identical snapshots except worker mode. The buggy job's durable first output, its process exit code 73 and recovered expired lease are recorded; output IDs are in the uniqueness assertion. Fixed mode records a ledger hit on retry and one output per logical operation. Completion latency is measured only for acknowledged jobs; throughput uses the full observation window; nearest-rank percentiles and samples are retained in reports. The first successful dependency response after restoration can have the same observed millisecond as the restore event, resulting in measured zero recovery time. An unavailable measurement is never presented as zero.

Evidence is in `evidence/healthy.json`, `buggy-crash.json`, `fixed-crash.json`, `latency.json`, `connection.json`, `cancelled.json`, `interrupted.json`, `comparison.json`. The exported browser report and actual screenshots are separate browser-run observations. Each JSON report carries its immutable snapshot, environment, lifecycle, actual records and cleanup evidence.

## Browser / UI record

The final browser rerun checks the loading state, creates and edits a scenario via the form and equivalent JSON view, starts a real buggy scenario, waits for a completed failed verdict, expands the persisted duplicate-output evidence, reruns fixed, asserts passed verdict, downloads and checks the report, compares matching runs and checks narrow layouts on comparison, run detail and environment plus keyboard navigation. The final rerun passed after a test-harness interception cleanup fix; the product was not changed to suppress a failure. Screenshots in `evidence/` are actual rendered browser captures with synthetic recorded data, not design mockups. `preview-overview.png`, `preview-comparison.png` and `preview-mobile.png` were captured after the lab returned to ready, using persisted successful browser-run reports. A fresh installation starts with no run history and only the four definitions.

## Observability

The native Jaeger binary was checksum verified against its official release. A synthetic span was exported via OTLP and returned by Jaeger's query API in `evidence/telemetry-jaeger.json`. The actual fixed experiment trace is stored in `evidence/trace-fixed-crash.json`, trace ID `47290588d0d78adcf480c52eff9c898d`. It includes actual runner, sample admission, worker and dependency spans via W3C trace propagation. The Docker Jaeger profile is configured but not deployed here. Remote collection is not implied by a configured endpoint.

## Verification history / corrections

Initial native startup could not create a Unix-domain socket; the standalone harness uses TCP-only loopback. Initial integration verification found a real timing problem: a fixed run reached cutoff before all jobs completed and a latency toxic expired before worker startup. Changed to a real IPC worker-ready barrier before timed fault activation, a bounded 30-second observation window, clean worker disconnection, and millisecond-preserving Date calculations. Re-executed with fresh isolated databases: all 8 integration checks and browser checks passed. Also verified rejection of excess/unsupported scenarios, optimistic version conflict, read-only observer permission, actual corruption detection, simultaneous start serialization and cleanup after a hard runner kill.

## Version references

- [Node LTS releases](https://nodejs.org/en/about/previous-releases)
- [Toxiproxy official release and API](https://github.com/Shopify/toxiproxy/releases/tag/v2.12.0)
- [OpenTelemetry SDK 3 migration](https://github.com/open-telemetry/opentelemetry-js/blob/main/doc/3.x/migration-guide.md)
- [Jaeger 2.23 getting started](https://www.jaegertracing.io/docs/2.23/getting-started/)
- [Official PostgreSQL container tags](https://hub.docker.com/_/postgres/tags?name=17.)
