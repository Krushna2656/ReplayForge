import { randomUUID, createHash } from "node:crypto";
import type pg from "pg";
import { tx, config, sampleEvent } from "../../packages/shared/db";
import { requestSchema } from "../../packages/shared/schema";
import type { z } from "zod";
export type Submission = z.infer<typeof requestSchema>;
export async function accept(db: pg.Pool, body: Submission) {
  const hash = createHash("sha256").update(JSON.stringify(body.payload)).digest("hex");
  return tx(db, async (c) => {
    const exists = await c.query("SELECT id FROM sample_runs WHERE id=$1", [body.runId]);
    if (!exists.rowCount)
      throw Object.assign(new Error("Unknown isolated run"), { statusCode: 404 });
    const id = randomUUID();
    const ins = await c.query(
      "INSERT INTO jobs(id,run_id,request_id,payload,payload_hash) VALUES($1,$2,$3,$4,$5) ON CONFLICT(run_id,request_id) DO NOTHING RETURNING *",
      [id, body.runId, body.requestId, body.payload, hash],
    );
    const row =
      ins.rows[0] ||
      (
        await c.query("SELECT * FROM jobs WHERE run_id=$1 AND request_id=$2", [
          body.runId,
          body.requestId,
        ])
      ).rows[0];
    if (row.payload_hash !== hash)
      throw Object.assign(new Error("Idempotency key reused with different payload"), {
        statusCode: 409,
      });
    if (ins.rowCount)
      await sampleEvent(c, body.runId, row.id, body.requestId, "accepted", "Job durably accepted");
    return { id: row.id, requestId: row.request_id, state: row.state, reused: !ins.rowCount };
  });
}
export async function claim(db: pg.Pool, run: string) {
  return tx(db, async (c) => {
    await c.query(
      "UPDATE jobs SET state='failed',last_error='Lease expired after final attempt',lease_id=NULL,lease_until=NULL WHERE run_id=$1 AND state='working' AND lease_until<=now() AND attempts>=max_attempts",
      [run],
    );
    const rows = await c.query(
      "SELECT * FROM jobs WHERE run_id=$1 AND attempts<max_attempts AND ((state='pending' AND next_attempt_at<=now()) OR (state='working' AND lease_until<=now())) ORDER BY accepted_at,request_id LIMIT 1 FOR UPDATE SKIP LOCKED",
      [run],
    );
    if (!rows.rowCount) return null;
    const old = rows.rows[0];
    const lease = randomUUID();
    const updated = (
      await c.query(
        "UPDATE jobs SET state='working',attempts=attempts+1,lease_id=$2,lease_until=now()+($3::int*interval '1 ms') WHERE id=$1 RETURNING *",
        [old.id, lease, config.leaseMs],
      )
    ).rows[0];
    await sampleEvent(
      c,
      run,
      old.id,
      old.request_id,
      old.state === "working" ? "lease_recovered" : "claimed",
      old.state === "working" ? "Expired lease recovered" : "Worker claimed job",
      { attempt: updated.attempts, lease },
    );
    return updated;
  });
}
export async function commitOutput(db: pg.Pool, job: any, result: unknown) {
  return tx(db, async (c) => {
    const locked = (
      await c.query(
        "SELECT * FROM jobs WHERE id=$1 AND state='working' AND lease_id=$2 AND lease_until>now() FOR UPDATE",
        [job.id, job.lease_id],
      )
    ).rows[0];
    if (!locked) return { owned: false, crash: false };
    const s = (await c.query("SELECT * FROM sample_runs WHERE id=$1 FOR UPDATE", [job.run_id]))
      .rows[0];
    const outputId = randomUUID();
    let inserted = true;
    if (s.mode === "fixed") {
      const ledger = await c.query(
        "INSERT INTO operation_ledger(run_id,request_id,job_id,output_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING output_id",
        [job.run_id, job.request_id, job.id, outputId],
      );
      inserted = !!ledger.rowCount;
    }
    if (inserted) {
      await c.query(
        "INSERT INTO outputs(id,run_id,job_id,request_id,result) VALUES($1,$2,$3,$4,$5)",
        [outputId, job.run_id, job.id, job.request_id, result],
      );
      await sampleEvent(
        c,
        job.run_id,
        job.id,
        job.request_id,
        "output_committed",
        "Output committed before acknowledgement",
        { outputId, attempt: job.attempts, mode: s.mode },
      );
    } else
      await sampleEvent(
        c,
        job.run_id,
        job.id,
        job.request_id,
        "ledger_hit",
        "Existing operation recognized; output not repeated",
        { attempt: job.attempts },
      );
    const crash =
      s.fail_request === job.request_id && !s.fail_consumed && job.attempts === 1 && inserted;
    if (crash) {
      await c.query("UPDATE sample_runs SET fail_consumed=true WHERE id=$1", [job.run_id]);
      await sampleEvent(
        c,
        job.run_id,
        job.id,
        job.request_id,
        "crash_barrier",
        "Durable one-shot failpoint consumed; exit after this transaction",
        { attempt: job.attempts, outputId },
      );
    }
    return { owned: true, crash };
  });
}
export async function acknowledge(db: pg.Pool, job: any) {
  return tx(db, async (c) => {
    const q = await c.query(
      "UPDATE jobs SET state='completed',completed_at=now(),lease_id=NULL,lease_until=NULL,last_error=NULL WHERE id=$1 AND state='working' AND lease_id=$2 AND lease_until>now() RETURNING id",
      [job.id, job.lease_id],
    );
    if (q.rowCount)
      await sampleEvent(c, job.run_id, job.id, job.request_id, "acknowledged", "Job completed", {
        attempt: job.attempts,
      });
    return !!q.rowCount;
  });
}
export async function fail(db: pg.Pool, job: any, reason: string) {
  return tx(db, async (c) => {
    const q = await c.query(
      "UPDATE jobs SET state=CASE WHEN attempts>=max_attempts THEN 'failed' ELSE 'pending' END,last_error=$3,lease_id=NULL,lease_until=NULL,next_attempt_at=now()+interval '250 milliseconds' WHERE id=$1 AND state='working' AND lease_id=$2 AND lease_until>now() RETURNING state",
      [job.id, job.lease_id, reason.slice(0, 200)],
    );
    if (q.rowCount)
      await sampleEvent(
        c,
        job.run_id,
        job.id,
        job.request_id,
        q.rows[0].state === "failed" ? "terminal_failure" : "retry_scheduled",
        "Dependency attempt failed",
        { attempt: job.attempts, reason },
      );
  });
}
