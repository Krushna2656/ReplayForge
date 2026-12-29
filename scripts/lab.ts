import EmbeddedPostgres from "embedded-postgres";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, access, open } from "node:fs/promises";
import { resolve } from "node:path";
import { config, pool, sleep } from "../packages/shared/db";
import { migrate } from "../infra/migrate";
import { seed } from "../infra/seed";

const root = resolve(".lab");
await mkdir(root, { recursive: true });

const datadir = resolve(root, "postgres");
const children: ChildProcess[] = [];
const runners: ChildProcess[] = [];

const pg = new EmbeddedPostgres({
  databaseDir: datadir,
  user: "postgres",
  password: "rf_local_admin",
  port: 55432,
  persistent: true,
  autoRehydrateSymlinks: true,
  postgresFlags: ["-h", "127.0.0.1", "-c", "unix_socket_directories="],
  initdbFlags: ["--locale=C", "--encoding=UTF8"],
  onLog: (s) => console.log("[postgres]", s),
  onError: console.error,
});

let started = false;

const start = async (name: string, cmd: string, args: string[]) => {
  const log = await open(resolve(root, name + ".log"), "w");
  const c = spawn(cmd, args, {
    stdio: ["ignore", log.fd, log.fd],
    env: process.env,
  });

  await log.close();
  children.push(c);

  if (name.startsWith("runner")) runners.push(c);

  c.once("exit", (code) => console.log(name, "exit", code));
  c.once("error", (e) => console.error(name, e));

  return c;
};

async function waitURL(url: string) {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (r.ok) return;
    } catch {}

    await sleep(200);
  }

  throw Error("Service did not become ready: " + url);
}

async function command(cmd: string, args: string[]) {
  return new Promise<number>((resolve, reject) => {
    const p = spawn(cmd, args, {
      stdio: "inherit",
      env: process.env,
      shell: process.platform === "win32",
    });

    p.once("error", reject);
    p.once("exit", (code) => resolve(code ?? 1));
  });
}

async function stopGroup(group: ChildProcess[], limit: number) {
  for (const c of group) {
    if (c.exitCode === null && c.signalCode === null) c.kill("SIGTERM");
  }

  const deadline = Date.now() + limit;

  while (group.some((c) => c.exitCode === null && c.signalCode === null) && Date.now() < deadline) {
    await sleep(100);
  }

  for (const c of group) {
    if (c.exitCode === null && c.signalCode === null) c.kill("SIGKILL");
  }
}

async function stop() {
  await stopGroup(runners, 8000);
  await stopGroup(
    children.filter((c) => !runners.includes(c)),
    3000,
  );

  if (started) await pg.stop();
}

let shutting = false;

process.on("SIGINT", () => {
  shutting = true;
});

process.on("SIGTERM", () => {
  shutting = true;
});

try {
  try {
    await access(resolve(datadir, "PG_VERSION"));
  } catch {
    await pg.initialise();
  }

  await pg.start();
  started = true;

  const admin = pool("postgresql://postgres:rf_local_admin@127.0.0.1:55432/postgres");

  for (const [role, password] of [
    ["rf_control", "rf_control_dev"],
    ["rf_sample", "rf_sample_dev"],
    ["rf_observer", "rf_observer_dev"],
  ]) {
    if (!(await admin.query("SELECT rolname FROM pg_roles WHERE rolname=$1", [role])).rowCount) {
      await admin.query("CREATE ROLE " + role + " LOGIN PASSWORD '" + password + "'");
    }
  }

  for (const [name, owner] of [
    ["replayforge_control", "rf_control"],
    ["replayforge_sample", "rf_sample"],
  ]) {
    if (!(await admin.query("SELECT datname FROM pg_database WHERE datname=$1", [name])).rowCount) {
      await admin.query(
        "CREATE DATABASE " + name + " OWNER " + owner + " ENCODING 'UTF8' TEMPLATE template0",
      );
    }
  }

  await admin.query(
    "REVOKE CONNECT ON DATABASE replayforge_control FROM PUBLIC; REVOKE CONNECT ON DATABASE replayforge_sample FROM PUBLIC; GRANT CONNECT ON DATABASE replayforge_control TO rf_control; GRANT CONNECT ON DATABASE replayforge_sample TO rf_sample,rf_observer",
  );

  await admin.end();
  await migrate();

  const sample = pool(config.sample);

  await sample.query(
    "GRANT USAGE ON SCHEMA public TO rf_observer; GRANT SELECT ON ALL TABLES IN SCHEMA public TO rf_observer; ALTER DEFAULT PRIVILEGES FOR ROLE rf_sample IN SCHEMA public GRANT SELECT ON TABLES TO rf_observer;",
  );

  await sample.end();
  await seed();

  const tox = process.env.TOXIPROXY_BIN || resolve(root, "bin", "toxiproxy-server");

  await access(tox);
  await start("toxiproxy", tox, ["-host", "127.0.0.1", "-port", "8474"]);
  await waitURL(config.proxyURL + "/version");

  const node = process.execPath;

  await start("sample", node, ["--import", "tsx", "apps/sample/api.ts"]);
  await waitURL(config.sampleURL + "/health");

  await start("control", node, ["--import", "tsx", "apps/control-api/index.ts"]);
  await waitURL("http://127.0.0.1:4200/api/health");

  const runner = await start("runner", node, ["--import", "tsx", "apps/runner/index.ts"]);

  process.env.RF_TEST_RUNNER_PID = String(runner.pid);

  await start("web", node, [
    "node_modules/vite/bin/vite.js",
    "--config",
    "apps/web/vite.config.ts",
    "--host",
    "127.0.0.1",
  ]);

  await waitURL("http://127.0.0.1:4173");

  for (let i = 0; i < 100; i++) {
    const r = await fetch("http://127.0.0.1:4200/api/environment");

    if ((await r.json()).ready) break;

    if (i === 99) throw Error("Lab runner not ready");

    await sleep(250);
  }

  console.log("ReplayForge lab ready at http://localhost:4173");

  if (process.argv.includes("--verify")) {
    const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
    const code = await command(pnpm, ["test:integration"]);

    // Interruption test ends its replacement runner; re-establish singleton for browser verification.
    if (runner.exitCode !== null || runner.signalCode !== null) {
      await start("runner-browser", node, ["--import", "tsx", "apps/runner/index.ts"]);
    }

    for (let i = 0; i < 80; i++) {
      const r = await fetch("http://127.0.0.1:4200/api/environment");

      if ((await r.json()).ready) break;

      await sleep(250);
    }

    const browser = await command(pnpm, ["test:browser"]);
    process.exitCode = code || browser;
  } else {
    while (!shutting) await sleep(250);
  }
} finally {
  await stop();
}
