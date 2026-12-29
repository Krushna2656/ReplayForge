# Implementation progress

| Milestone                                                                                | Status                                                                     |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Inspect workspace/runtime and define isolated architecture                               | Complete                                                                   |
| Durable PostgreSQL sample, idempotency contract, lease recovery                          | Implemented and verified                                                   |
| Real buggy/fixed worker crash and independent record verification                        | Implemented and verified                                                   |
| Toxiproxy latency/interruption, cancel, stale runner reconciliation                      | Implemented and verified                                                   |
| React workbench, scenario versioning/form/JSON, history, assertions, comparison, reports | Implemented and browser-tested                                             |
| OpenTelemetry SDK 3 instrumentation and native Jaeger query                              | Implemented and collector-tested                                           |
| Pinned dependencies/lockfile, migration tracking, Compose, CI, docs                      | Complete (native verification; Docker deployment and remote CI unexecuted) |

## Actual blockers / resolution

- Docker CLI and daemon are unavailable in the cloud computer. Real native PostgreSQL 17.12 (embedded distribution) and official Toxiproxy 2.12.0 were started instead, not mocked. Docker Compose YAML was parsed and images verified against official registries, but Compose deployment and the remote CI workflow cannot be executed here.
- Native sandbox blocks Unix-domain sockets; the lab binds PostgreSQL using TCP loopback and runs TypeScript through Node's TSX import hook. This does not alter database semantics.
- First full verification exposed a worker-start timing issue: a timed toxic was removed before the worker reached the dependency, and one fixed run reached the cutoff with 19 pending jobs. The runner now waits on a real worker-ready IPC signal before arming network faults; observation cap is 30 seconds, still state-based and bounded. Reran integration and browser checks with real services successfully.
- Optional Jaeger native binary was fetched from the official release, checksum-verified, and both a synthetic trace and actual fixed-crash experiment trace were queried successfully. The Docker telemetry profile is configured but not deployed here.

All requested core workflows are implemented and real-service/browser verified. Final source package contains the verified project and evidence. Next user step: extract the source and run the lab using the README. Docker deployment verification remains unexecuted on this computer; native verification is documented with actual reports and screenshots. No public hosting or external targets were used.
