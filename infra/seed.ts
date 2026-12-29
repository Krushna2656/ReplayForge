import { config, pool, tx } from "../packages/shared/db";
import { presets } from "../packages/shared/schema";
export async function seed() {
  const db = pool(config.control);
  try {
    await tx(db, async (c) => {
      for (const [id, s] of Object.entries(presets)) {
        await c.query(
          "INSERT INTO scenarios(id,name,definition) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING",
          [id, s.name, s],
        );
        await c.query(
          "INSERT INTO scenario_versions(scenario_id,version,definition) VALUES($1,1,$2) ON CONFLICT DO NOTHING",
          [id, s],
        );
      }
    });
  } finally {
    await db.end();
  }
}
if (process.argv[1]?.endsWith("seed.ts")) {
  await seed();
  console.log("Four preset definitions seeded; existing edits preserved.");
}
