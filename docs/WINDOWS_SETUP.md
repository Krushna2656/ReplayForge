# Windows quickstart

The source ZIP is not a preinstalled executable. Extract the single replayforge folder and open it in VS Code. The root contains `package.json`, `compose.yaml` and `apps`.

## Option A — Docker Desktop (recommended)

If Docker Desktop is installed and running, open a PowerShell terminal from the project root:

```powershell
docker --version
docker compose version
docker compose up --build
```

Wait for services to start, then open http://localhost:4173 and check Environment / guide. Stop using Ctrl+C, then `docker compose down`; the database volume is preserved. Docker Desktop setup requirements: [official Windows installation guide](https://docs.docker.com/desktop/setup/install/windows-install/). This Docker workflow is supplied but could not be started in the cloud environment; the same real services were verified via the native harness instead.

## Option B — native lab (no Docker)

Install Node.js 24 LTS from the official [Node.js downloads](https://nodejs.org/en/download). Open a new PowerShell terminal:

```powershell
node --version
corepack enable
corepack prepare pnpm@11.25.0 --activate
pnpm --version
pnpm install --frozen-lockfile
```

If Corepack is unavailable, install the pinned pnpm with `npm install -g pnpm@11.25.0` instead.

Download the Windows x64 server executable from the official [Toxiproxy 2.12.0 release](https://github.com/Shopify/toxiproxy/releases/tag/v2.12.0): select `toxiproxy-server-windows-amd64.exe` from Assets. Place it in the existing project root under a new `.lab\bin` directory:

```powershell
New-Item -ItemType Directory -Force .lab\bin
# Move the downloaded toxiproxy-server-windows-amd64.exe into .lab\bin.
$env:TOXIPROXY_BIN = (Resolve-Path ".lab\bin\toxiproxy-server-windows-amd64.exe").Path
& $env:TOXIPROXY_BIN -version
pnpm lab
```

The harness initializes real local PostgreSQL, seeds scenario definitions, starts the sample/control/runner/web services and logs readiness. Open http://localhost:4173. It uses ports 55432, 8474, 4200, 4201, 4202 and 4173. Keep the terminal open; Ctrl+C stops the lab; any interrupted run will be reconciled on restart. Existing databases in `.lab\postgres` are preserved. No provider API key is needed.

For verification: `pnpm test`, `pnpm build`. With a running-compatible Chromium install from `pnpm exec playwright install chromium`, the full harness is `pnpm lab --verify` (stop other lab instance first). Windows execution was not available for verification; Linux native runs and Chromium were exercised.
