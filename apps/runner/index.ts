import { config, pool, sleep } from "../../packages/shared/db";
import { execute, queued, reconcile, pulse } from "./engine";
import { telemetry, shutdownTelemetry } from "../../packages/shared/telemetry";
telemetry("replayforge-runner");
const control = pool(config.control),
  sample = pool(config.sample),
  observer = pool(config.observer),
  services = { control, sample, observer };
const lock = await control.connect();
const acquired = (await lock.query("SELECT pg_try_advisory_lock(742019331) AS acquired")).rows[0]
  .acquired;
if (!acquired) {
  console.error("Another runner owns the lab.");
  lock.release();
  await control.end();
  process.exit(2);
}
let stopping = false;
process.on("SIGTERM", () => (stopping = true));
process.on("SIGINT", () => (stopping = true));
try {
  let ready = false;
  while (!stopping && !ready) {
    try {
      await reconcile(services);
      ready = true;
    } catch (e) {
      await pulse(control, "blocked", (e as Error).message);
      await sleep(1000);
    }
  }
  while (!stopping) {
    await pulse(control, "ready", "Ready for an isolated run");
    const row = await queued(control);
    if (row) await execute(services, row, () => stopping);
    else await sleep(200);
  }
} finally {
  await pulse(control, "offline", "Runner stopped").catch(() => {});
  await lock.query("SELECT pg_advisory_unlock(742019331)").catch(() => {});
  lock.release();
  await Promise.all([control.end(), sample.end(), observer.end()]);
  await shutdownTelemetry();
}
