import path from "node:path";
import { runMigrations } from "@1stplate/db/migrate";
import { seedExercises, seedFoods } from "@1stplate/db/seed";

/** Bring the database schema and built-in data up to date. Set SKIP_MIGRATIONS=1 to manage it yourself. */
export async function migrateOnBoot() {
  if (process.env.SKIP_MIGRATIONS === "1") return;

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  // cwd is apps/web both in `next dev` and in the standalone server.
  const dbPackage = process.env.DB_PACKAGE_DIR ?? path.join(process.cwd(), "../../packages/db");
  await runMigrations(url, path.join(dbPackage, "migrations"));
  await seedExercises(url, path.join(dbPackage, "seed"));
  await seedFoods(url, path.join(dbPackage, "seed"));
}
