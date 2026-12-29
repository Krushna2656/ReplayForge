
  <h1 align="center">⚡ ReplayForge — Reliability Engineering Workbench</h1>
  <p align="center">
    <strong>Reproduce failures. Verify the fix. Prove correctness.</strong>
  </p>
  <p align="center">
    A full-stack reliability engineering platform for simulating real-world service failures, testing worker recovery, and independently verifying persisted results.
  </p>
  <p align="center">
  <img src="https://skillicons.dev/icons?i=ts,js,react,vite,tailwind,nodejs,postgres,docker,git,github" alt="Tech Stack" />
</p>
</p>

---

## 🌐 Project Links

| Resource | Link |
|---|---|
| GitHub Repository | [ReplayForge](https://github.com/Krushna2656/ReplayForge) |
| Project Documentation | [`docs/`](docs/) |
| Architecture Guide | [ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Demo Guide | [DEMO.md](docs/DEMO.md) |
| Verification Guide | [VERIFICATION.md](docs/VERIFICATION.md) |
| Local Application | http://localhost:4173 |

ReplayForge currently runs as a local Docker-based engineering lab. A public production deployment is not claimed.

---

---

<h2 align="center">📸 Application Screenshots</h2>

<p align="center">
  <b>ReplayForge — Explore the application interface and reliability experiments.</b>
</p>

### 1. Dashboard <br>

<img width="1902" height="911" alt="Screenshot 2026-12-29 151148" src="https://github.com/user-attachments/assets/e20061e6-8888-410b-b446-bd8ae3eaa60d" /><br>


### 2. Scenario Runner<br>

<img width="100%" height="912" alt="image" src="https://github.com/user-attachments/assets/292f587f-2962-44ca-acdc-35435451a816" /><br>


### 3. Run Results<br>

<img width="1902" height="907" alt="image" src="https://github.com/user-attachments/assets/2d248d0c-a724-4c9f-a009-fc65d694677f" /><br> <br>

<img width="1901" height="911" alt="image" src="https://github.com/user-attachments/assets/4bb5e060-7a11-4919-91f8-0364ef5f9159" /><br><br>



### 4. Buggy vs Fixed Comparison<br>

<img width="1902" height="907" alt="image" src="https://github.com/user-attachments/assets/9d029a95-23fd-4b0d-b3aa-3d85650b84fa" /> <br> <br>

<img width="1901" height="905" alt="image" src="https://github.com/user-attachments/assets/803f4f6e-cfd5-421a-9755-1371da289188" />



### 5. Experiment Details<br>

<img width="1902" height="912" alt="image" src="https://github.com/user-attachments/assets/45df4615-5010-422e-9f9b-3fa885d0afb7" /> <br><br>


---

## 📸 Application Overview

ReplayForge provides a dedicated engineering workbench for intentionally reproducing application failures and examining whether the system recovers without corrupting persisted data.

### Core Workbench

The application provides:

- Overview dashboard
- Scenario management
- Experiment run history
- Before-and-after comparison
- Environment and readiness checks
- Correctness reports and evidence exports

### Application Workflow

1. Select a predefined failure scenario.
2. Run a controlled experiment.
3. Observe worker behavior, retries and failures.
4. Independently verify persisted database records.
5. Compare buggy and fixed implementations.
6. Export experiment evidence.

---

## 📌 Project Overview

ReplayForge is a full-stack reliability engineering workbench built around real PostgreSQL queues, worker crashes, network faults and independently verified evidence.

The platform helps developers investigate an important engineering problem:

> What happens when a service fails after committing a database operation but before acknowledging the job?

### Consider a Report-Generation Service

1. A request enters a durable queue.
2. A worker claims the job.
3. The worker saves a report in the database.
4. The worker crashes before acknowledging completion.
5. The queue retries the job.
6. A naive implementation may save another report. The request appears to have completed, but the database now contains duplicate persisted effects.

ReplayForge reproduces this situation under controlled conditions and verifies whether the corrected implementation prevents duplicate outputs.

### The Core Invariant

For every accepted logical request, the completed operation should produce exactly one correct persisted output.

A retry of the same logical request must not create an additional output.

---

## ✨ Key Features

### 1. Reliability Experiment Dashboard

- Centralized engineering workbench.
- Overview of experiment activity.
- Correctness summary and detected failures.
- Latest observed duplicate information.
- Environment readiness indicators.

### 2. Scenario Management

- Predefined healthy baseline scenario.
- Crash-after-commit scenario.
- Dependency latency scenario.
- Connection interruption scenario.
- Scenario form and JSON configuration.
- Configurable workload, concurrency and seed.
- Version-aware scenario updates.

### 3. Controlled Failure Simulation

- Worker process crashes.
- Durable job retries.
- Lease expiration and recovery.
- Dependency latency injection.
- Network connection interruption.
- Controlled experiment cancellation.

### 4. Buggy vs Fixed Worker Comparison

- Execute the same workload using different worker modes.
- Compare persisted outputs.
- Detect duplicate operations.
- Verify job/output consistency.
- Compare recovery and performance metrics.

### 5. Independent Correctness Verification

- Read-only database observations.
- Repeatable-read verification.
- Unique operation ledger checks.
- Output consistency assertions.
- Independent correctness verdicts.

### 6. Evidence & Reporting

- Persistent experiment history.
- Detailed run observations.
- Timeline events and metrics.
- JSON evidence export.
- Markdown report export.
- Trace correlation using run and request IDs.

### 7. Observability

- OpenTelemetry instrumentation.
- W3C trace context propagation.
- Runner and worker trace correlation.
- Dependency request tracing.
- Optional Jaeger trace visualization.

---

## 🧪 Demonstrated Experiment Results

ReplayForge was tested using controlled synthetic workloads and actual database observations.

The following results are from the documented v1 experiments.

| Scenario | Verdict | Accepted | Completed | Outputs | Duplicates |
|---|---:|---:|---:|---:|---:|
| Healthy baseline | PASS | 20 | 20 | 20 | 0 |
| Buggy crash | FAIL | 20 | 20 | 21 | 1 |
| Fixed crash | PASS | 20 | 20 | 20 | 0 |
| Dependency latency | PASS | 20 | 20 | 20 | 0 |
| Connection interruption | PASS | 20 | 20 | 20 | 0 |

### The Most Important Result

**Buggy implementation:**

- 20 requests accepted.
- 20 jobs completed.
- 21 persisted outputs.
- 1 duplicate detected.
- Correctness verification failed.

**Fixed implementation:**

- Same 20-request workload.
- Same crash scenario.
- 20 persisted outputs.
- 0 duplicates.
- Correctness verification passed.

The fixed implementation uses a unique operation ledger and an atomic database transaction to prevent duplicate persisted effects during retries.

Completion alone does not prove correctness. ReplayForge verifies what was actually persisted.

### Network Fault Results

| Scenario | Dependency Errors | Dependency p95 |
|---|---:|---:|
| Healthy | 0 | 22.6 ms |
| Buggy crash | 0 | 35.4 ms |
| Fixed crash | 0 | 29.2 ms |
| Dependency latency | 0 | 358.4 ms |
| Connection interruption | 15 | 73.1 ms |

**Measurement note:** These are individual controlled experiments, not benchmarks, SLAs or production performance guarantees. Timing and retry counts can vary by machine.

---

## 🏗️ System Architecture

ReplayForge follows a modular TypeScript monorepo architecture that separates experiment orchestration, durable workload execution, network fault injection and independent correctness verification.

<img width="2458" height="1844" alt="mermaid-diagram (1)" src="https://github.com/user-attachments/assets/9a746f95-7af7-4ba4-9c2f-a702ae18c5af" />


### Architecture Components

| Component | Responsibility |
|---|---|
| React Workbench | Scenario configuration, experiment dashboard, run history and comparison. |
| Control API | Validates requests, manages versions and provides run evidence. |
| Control PostgreSQL | Stores immutable scenario snapshots, run state, events and reports. |
| Experiment Runner / Supervisor | Orchestrates workloads, faults, worker crashes, recovery and cleanup. |
| Sample API & Worker | Executes real synthetic jobs using durable queues and lease-based retries. |
| Sample PostgreSQL | Stores jobs, outputs, operation ledger and dependency attempts. |
| Toxiproxy | Injects controlled network latency and connection interruptions. |
| Independent Verifier | Reads actual persisted records and checks correctness invariants. |
| OpenTelemetry & Jaeger | Captures correlated traces for investigating experiment behavior. |

### Core Execution Flow

1. Select or configure an experiment scenario.
2. The Control API persists an immutable run snapshot.
3. The runner submits synthetic jobs to the sample API.
4. The worker claims jobs and processes them through the dependency path.
5. The selected fault is injected and recovery is observed.
6. The independent verifier checks persisted outputs for correctness.
7. Results, metrics and traces are stored and displayed in the workbench.

### Database Isolation

The system uses one PostgreSQL server with two independent databases:

- Control database
- Sample database

Separate database roles are used for control and sample operations. The observer role is restricted to read-only access to sample records.

Toxiproxy affects the synthetic dependency path rather than the queue or control API.

The lab runs against a predefined isolated sample application. It uses real database operations, worker crashes and network faults without touching production systems or real customer data.

---

## 🛠️ Technology Stack

### Frontend

| Technology | Purpose |
|---|---|
| React | Component-based user interface |
| TypeScript | Type-safe application development |
| Vite | Frontend development and build tooling |
| Tailwind CSS | Responsive styling |
| Lucide | Interface icons |

### Backend

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime |
| Fastify | HTTP API framework |
| TypeScript | Backend implementation |
| Zod | Input validation and schema definitions |

### Database & Reliability

| Technology | Purpose |
|---|---|
| PostgreSQL 17.12 | Durable persistence and transactions |
| pg | PostgreSQL database connectivity |
| Unique Constraints | Duplicate operation prevention |
| Advisory Locks | Singleton runner coordination |
| Database Leases | Job ownership and recovery |

### Fault Injection & Observability

| Technology | Purpose |
|---|---|
| Toxiproxy 2.12.0 | Network fault simulation |
| OpenTelemetry | Distributed tracing |
| Jaeger 2.23.0 | Trace visualization |
| W3C Trace Context | Trace propagation |

### Testing & Development

| Technology | Purpose |
|---|---|
| Vitest | Unit and integration testing |
| Playwright | Browser automation |
| TypeScript | Static type checking |
| ESLint | Code quality |
| Prettier | Code formatting |
| Docker Compose | Local infrastructure |
| pnpm | Monorepo package management |

---

## 📂 Project Structure

```text
ReplayForge/
├── .github/
│   └── workflows/
│       └── ci.yml
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── App.tsx
│   │   │   ├── Scenarios.tsx
│   │   │   ├── Runs.tsx
│   │   │   ├── Compare.tsx
│   │   │   ├── Environment.tsx
│   │   │   ├── api.ts
│   │   │   ├── components.tsx
│   │   │   ├── main.tsx
│   │   │   ├── styles.css
│   │   │   └── types.ts
│   │   ├── index.html
│   │   ├── package.json
│   │   ├── postcss.config.cjs
│   │   ├── tailwind.config.cjs
│   │   └── vite.config.ts
│   ├── control-api/
│   │   ├── index.ts
│   │   └── package.json
│   ├── runner/
│   │   ├── index.ts
│   │   ├── engine.ts
│   │   ├── proxy.ts
│   │   └── package.json
│   └── sample/
│       ├── api.ts
│       ├── jobs.ts
│       ├── worker.ts
│       └── package.json
├── packages/
│   ├── shared/
│   │   ├── db.ts
│   │   ├── schema.ts
│   │   ├── telemetry.ts
│   │   └── package.json
│   └── verifier/
│       ├── index.ts
│       ├── report.ts
│       └── package.json
├── infra/
│   ├── migrations/
│   │   ├── control.sql
│   │   └── sample.sql
│   ├── init.sql
│   ├── migrate.ts
│   └── seed.ts
├── scenarios/
│   ├── healthy.json
│   ├── crash.json
│   ├── latency.json
│   └── connection.json
├── tests/
│   ├── unit.test.ts
│   ├── integration.test.ts
│   └── browser.spec.ts
├── scripts/
│   ├── lab.ts
│   └── verify-collector.ts
├── evidence/
│   ├── healthy.json
│   ├── buggy-crash.json
│   ├── fixed-crash.json
│   ├── comparison.json
│   ├── latency.json
│   ├── connection.json
│   ├── trace-fixed-crash.json
│   └── ... (additional evidence and browser images)
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DEMO.md
│   ├── INTERVIEW.md
│   ├── LIMITATIONS.md
│   ├── PROGRESS.md
│   ├── VERIFICATION.md
│   └── WINDOWS_SETUP.md
├── .dockerignore
├── .env.example
├── .gitignore
├── .prettierignore
├── .prettierrc.json
├── compose.yaml
├── Dockerfile
├── eslint.config.mjs
├── package.json
├── playwright.config.ts
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
├── tsconfig.json
├── vitest.config.ts
└── README.md
```

---

## ⚙️ Installation & Setup

### Prerequisites

Install the following tools:

- Docker Desktop
- WSL 2 (recommended for Windows Docker Desktop)
- Git
- Visual Studio Code

Docker mode does not require a separate PostgreSQL installation, Python installation or paid AI API key.

### 1. Clone the Repository

```bash
git clone https://github.com/Krushna2656/ReplayForge.git
cd ReplayForge
```

### 2. Start Docker Desktop

Open Docker Desktop and ensure the Docker engine is running.

Verify Docker:

```bash
docker --version
docker compose version
```

### 3. Validate Docker Configuration

From the ReplayForge root directory:

```bash
docker info --format '{{.ServerVersion}}'
```

Validate Compose:

```bash
docker compose config -q
```

### 4. Start ReplayForge

Build and start the application:

```bash
docker compose up --build
```

Docker Compose starts the application services, databases, migrations and supporting infrastructure.

### 5. Open the Application

Visit:

```text
http://localhost:4173
```

Open the Environment / guide section and refresh readiness checks.

You can also inspect the environment endpoint:

```text
http://localhost:4173/api/environment
```

The endpoint provides readiness information and reasons for unsuccessful checks.

### 6. Stop the Application

Press `Ctrl + C` in the terminal if Compose is running in attached mode.

Then run:

```bash
docker compose down
```

To start it again:

```bash
docker compose up
```

**Important:** Avoid `docker compose down -v` unless you intentionally want to delete the local database volumes and their stored data.

---

## 🧭 How to Use ReplayForge

Follow this workflow to reproduce the main reliability experiment.

### Step 1 — Check Environment

Navigate to:

```text
Environment / guide → Refresh
```

**Expected result:** all five readiness checks should be READY.

### Step 2 — Run Healthy Baseline

Navigate to:

```text
Overview → Run healthy baseline
```

**Expected result:**

- 20 accepted requests.
- 20 completed jobs.
- 20 outputs.
- 0 duplicates.
- PASS verdict.

### Step 3 — Reproduce the Bug

Navigate to:

```text
Scenarios → Crash after commit → Run buggy
```

**Expected result:**

- 20 jobs completed.
- 21 outputs persisted.
- 1 duplicate detected.
- FAIL verdict.

### Step 4 — Verify the Fix

Open the buggy run and select:

```text
Rerun fixed
```

**Expected result:**

- Same original scenario snapshot.
- Same workload.
- 20 outputs.
- 0 duplicates.
- PASS verdict.

### Step 5 — Compare Results

Navigate to:

```text
Compare → Select baseline and candidate → Compare
```

Inspect:

- Duplicate output difference.
- Correctness assertions.
- Completion metrics.
- Recovery metrics.
- Dependency metrics.

### Step 6 — Export Evidence

Open the run details and export:

- JSON evidence
- Markdown report

You can also experiment with Dependency latency and Connection interruption presets.

**Default workload:** 20 requests, concurrency 2, seed 42.

---

## 🔌 Core REST API

ReplayForge exposes a control API for managing scenarios, running experiments and exporting results.

| Endpoint | Method | Description |
|---|---|---|
| `/api/environment` | GET | Environment readiness checks |
| `/api/scenarios` | GET | List scenarios |
| `/api/scenarios` | POST | Create scenario |
| `/api/scenarios/:id` | PUT | Update scenario |
| `/api/runs` | GET | Retrieve run history |
| `/api/runs` | POST | Start an experiment |
| `/api/runs/:id` | GET | Retrieve run details |
| `/api/runs/:id/cancel` | POST | Request cancellation |
| `/api/runs/:id/rerun` | POST | Rerun a scenario |
| `/api/compare` | GET | Retrieve comparable runs |
| `/api/compare/:id/export` | GET | Export evidence |

---

## 🔐 Reliability & Correctness Design

### Idempotent Operation Ledger

The fixed worker uses a unique operation ledger with the key:

```text
(run_id, request_id)
```

The ledger claim and output creation occur in the same database transaction.

This ensures that a retry can identify an already committed logical operation rather than inserting another output.

### Lease-Based Job Processing

- Workers claim jobs using leases.
- Lease ownership is checked before acknowledgement.
- Expired leases allow recovery and retry.
- Worker readiness is coordinated before fault activation.

### Independent Verification

The verifier observes actual persisted database records using read-only repeatable-read observations.

It checks:

- Accepted request accounting.
- Completed job accounting.
- Persisted output uniqueness.
- Job/output consistency.
- Operation ledger consistency.

### Important Engineering Distinction

ReplayForge demonstrates idempotent persisted database effects in its synthetic sample service.

It does not provide a universal exactly-once guarantee for arbitrary external systems. Payments, emails and third-party APIs require their own idempotency and recovery designs.

---

## 🧪 Testing & Quality Assurance

The documented v1 validation includes:

| Test / Check | Recorded Result |
|---|---|
| Unit tests | 6/6 after targeted regression test |
| Integration tests | 8/8 at v1 delivery |
| Playwright browser workflow | 1/1 |
| Frontend production build | Passed |
| Formatting and lint checks | Passed at v1 delivery |
| Type checking | Rerun after listener fix |
| Native Jaeger trace | Successfully queried |
| Environment readiness after listener fix | All five checks READY |

### Browser Workflow Coverage

The documented Playwright workflow covers:

- Scenario form and JSON configuration.
- Crash experiment.
- Buggy and fixed comparison.
- Evidence export.
- Narrow-layout behavior.

### Validation Scope

Native cloud-lab verification and Windows Docker execution are distinct validation environments.

The documented post-fix Windows user-side verification was still pending in the project report. Repeat the Windows Compose experiments before claiming that every environment has passed.

---

## 📊 Observability

ReplayForge integrates OpenTelemetry to trace the execution path across:

- Runner
- Sample API
- Worker
- Synthetic dependency

Run IDs, request IDs and trace IDs help correlate experiment events.

The project also includes a recorded fixed-crash trace:

```text
47290588d0d78adcf480c52eff9c898d
```

The trace is documented in:

```text
evidence/trace-fixed-crash.json
```

Native Jaeger was queried successfully during documented verification.

---

## 🔒 Environment Variables & Security

ReplayForge includes `.env.example` with disposable local development defaults.

```env
CONTROL_DATABASE_URL=postgresql://rf_control:rf_control_dev@127.0.0.1:55432/replayforge_control

SAMPLE_DATABASE_URL=postgresql://rf_sample:rf_sample_dev@127.0.0.1:55432/replayforge_sample

OBSERVER_DATABASE_URL=postgresql://rf_observer:rf_observer_dev@127.0.0.1:55432/replayforge_sample

API_PORT=4200
SAMPLE_PORT=4201

LAB_HOST=127.0.0.1
SAMPLE_URL=http://127.0.0.1:4201

TOXIPROXY_URL=http://127.0.0.1:8474
PROXY_LISTEN=127.0.0.1:4202
PROXY_UPSTREAM=127.0.0.1:4201

DEPENDENCY_URL=http://127.0.0.1:4202/internal/dependency
```

These are disposable local lab defaults, not production credentials.

### Security Practices

- Separate control and sample database roles.
- Read-only observer access.
- Isolated synthetic workload.
- Bounded experiment execution.
- No real customer records required.
- No paid AI API required.
- Local development credentials excluded from Git.
- Network faults restricted to the synthetic dependency path.

Never commit real credentials, production database URLs or private API keys to GitHub.

---

## 🚀 Future Enhancements

Potential directions for future versions:

- Explicit adapters for additional local applications.
- More failure-injection scenarios.
- Repeated experiment trials and revision-tagged evidence.
- Expanded workload configuration.
- Additional recovery and consistency assertions.
- Improved experiment analytics.
- Stronger authentication and access controls.
- More comprehensive Windows and remote CI validation.

---

## ⚠️ Limitations & Disclaimer

ReplayForge v1 is a controlled reliability-testing lab, not a production monitoring or production deployment platform.

### Current Scope Includes

- One predefined synthetic report service.
- One active experiment at a time.
- Controlled local test infrastructure.
- No arbitrary production URLs.
- No production customer data.
- No production authentication or custom service adapters.

Connecting another application would require a dedicated adapter, workload mapping and safe isolated test environment.

This project is developed for educational, engineering and portfolio purposes.

---

## 👨‍💻 Developer

**Krushna Jadhav**

Full Stack Developer | Computer Engineering

- GitHub: [Krushna2656](https://github.com/Krushna2656)
- Project Repository: [ReplayForge](https://github.com/Krushna2656/ReplayForge)

### Project Development

ReplayForge was developed through an AI-assisted implementation and verification workflow. The project documentation distinguishes recorded experiment results from work that still requires additional environment validation.

---

<p align="center">
  <strong>Break it on purpose. Prove it recovers.</strong>
  <br />
  Built with ❤️ for Reliability Engineering.
</p>
