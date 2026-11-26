import path from "node:path";
import { runMigrations } from "@1stplate/db/migrate";

/** Bring the database schema up to date. Set SKIP_MIGRATIONS=1 to manage it yourself. */
export async function migrateOnBoot() {
  if (process.env.SKIP_MIGRATIONS === "1") return;

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  // cwd is apps/web both in `next dev` and in the standalone server.
  const folder =
    process.env.MIGRATIONS_DIR ?? path.join(process.cwd(), "../../packages/db/migrations");
  await runMigrations(url, folder);
}
