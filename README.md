# ReplayForge

**Break it on purpose. Prove it recovers.**

A local reliability engineering workbench for controlled failures against a synthetic report-generation service. ReplayForge persists scenario definitions, immutable runs, actual network fault activation, job outcomes, independent correctness assertions, measured latency, cleanup and before/after reports. It is a teaching lab for durable job queues and idempotent database effects, not a public traffic generator.

## Quick start (Windows/macOS/Linux)

For exact VS Code PowerShell instructions, see [WINDOWS_SETUP.md](docs/WINDOWS_SETUP.md).

Install Docker Desktop/Engine with Compose v2 and launch Docker. From the extracted repository root:

```sh
docker compose up --build
```

Open **http://localhost:4173**. Environment / guide should show all five components ready. No API key, external database account, or cloud service needed. The lab exposes only the web port on loopback; sample API, fault API and database stay internal. Stop with `docker compose down` (preserves named database volume and run history). Do not use `down -v` unless you deliberately intend to delete the disposable lab and all evidence.

If running without Docker on a supported Linux/macOS/Windows machine, install Node 24 LTS and pnpm 11.25.0; standalone harness uses actual PostgreSQL 17 via embedded-postgres, not an imitation. Obtain the platform-specific Toxiproxy **2.12.0** server from the official [release](https://github.com/Shopify/toxiproxy/releases/tag/v2.12.0), extract the executable and set `TOXIPROXY_BIN` to its absolute path. On Linux x64 the official binary may be placed at `.lab/bin/toxiproxy-server`, with execute permission. Then:

```sh
corepack enable
corepack prepare pnpm@11.25.0 --activate
pnpm install --frozen-lockfile
pnpm lab
```

The standalone harness initializes separate databases/roles on port 55432, starts the proxy at 8474, sample API on 4201, worker dependency path on 4202, control API on 4200 and web on 4173. Keep the terminal open. Persistent lab data is under `.lab/postgres`; no external credentials. Do not run both deployment modes simultaneously. On Windows use `$env:TOXIPROXY_BIN='C:\path\to\toxiproxy-server.exe'` in PowerShell. Check Environment if any component is blocked.

## Demo

Follow [DEMO.md](docs/DEMO.md). Run healthy baseline, then **Crash after commit / Run buggy**. Open the failed uniqueness assertion and output IDs. Click **Rerun fixed**, wait for completion, compare matching runs and export JSON or Markdown. The worker intentionally exits at the durable barrier only once; the next process recovers the expired lease. Fixed design uses an atomic operation ledger claim and output insertion. See [architecture](docs/ARCHITECTURE.md).

## Tests and evidence

```sh
pnpm format:check
pnpm lint
pnpm check
pnpm test
pnpm build
# Full real-service and browser verification:
pnpm exec playwright install chromium
pnpm lab --verify
```

Full verification requires available PostgreSQL binaries and Toxiproxy, plus a compatible Chromium install. `PLAYWRIGHT_EXECUTABLE_PATH` may select an existing Chromium binary. Integration tests execute on real services with isolated run IDs; the interruption test is launched by the harness and only kills the exact runner PID the harness starts. Do not point tests at a production system. Results: [VERIFICATION.md](docs/VERIFICATION.md). Recorded evidence is under `evidence/`.

## Configuration

Compose provides disposable local defaults. For custom native services, export variables from [.env.example](.env.example) in the shell before starting components; it is a template, not automatically loaded. Control and sample credentials must stay separate; observation role has SELECT only. Workload caps: 200 requests, concurrency 10, 45s observation, 5s fault duration. See [limitations](docs/LIMITATIONS.md).

### Optional telemetry

Actual OpenTelemetry spans are emitted to local console logs by default and correlation IDs persist in events. To enable Jaeger in Compose, set `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=http://jaeger:4318/v1/traces` and `TRACE_VIEWER_URL=http://localhost:16686` in Compose's root `.env`, then `docker compose --profile telemetry up --build`. Remote export is configured, not assumed delivered; inspect collector health and trace IDs. To validate a running native or host-exposed collector, set `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` and `TRACE_VIEWER_URL` in the shell, then run `pnpm test:telemetry`. For Compose, the collector remains internal; apps submit spans through its service hostname. The separate native collector check was exercised locally. No public tracing service is required.

## API

All paths served via the local web proxy `/api`. `GET /environment`, `GET /scenarios`, `POST /scenarios`, `PUT /scenarios/:id` (version and definition), `GET/POST /runs` (scenarioId and optional mode), `GET /runs/:id`, `POST /runs/:id/rerun`, `POST /runs/:id/cancel`, `GET /compare?baseline=...&candidate=...`, `GET /runs/:id/export?format=json|md`. Errors include correlation IDs. The sample's internal request endpoint is not a public product feature.
