import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, pool, tx } from "../packages/shared/db";
export async function migrate() {
  for (const [url, file] of [
    [config.control, "control.sql"],
    [config.sample, "sample.sql"],
  ] as const) {
    const db = pool(url);
    try {
      const sql = await readFile(new URL("./migrations/" + file, import.meta.url), "utf8"),
        digest = createHash("sha256").update(sql).digest("hex");
      await tx(db, async (c) => {
        await c.query(
          "CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())",
        );
        const applied = (
          await c.query("SELECT checksum FROM schema_migrations WHERE version='001'")
        ).rows[0];
        if (applied && applied.checksum !== digest)
          throw Error("Applied migration checksum changed; create a new version");
        if (!applied) {
          await c.query(sql);
          await c.query("INSERT INTO schema_migrations(version,checksum) VALUES('001',$1)", [
            digest,
          ]);
        }
      });
    } finally {
      await db.end();
    }
  }
}
if (process.argv[1]?.endsWith("migrate.ts")) {
  await migrate();
  console.log("Control and sample schema migrations applied.");
}
