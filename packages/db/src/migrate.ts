import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/** Arbitrary constant; serialises migrations when several instances boot at once. */
const LOCK_KEY = 1_577_836_800;

/** Apply pending migrations. Safe to call on every boot. */
export async function runMigrations(url: string, migrationsFolder: string) {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  const db = drizzle({ client });
  try {
    await db.execute(sql`select pg_advisory_lock(${LOCK_KEY})`);
    await migrate(db, { migrationsFolder });
  } finally {
    await client.end();
  }
}
