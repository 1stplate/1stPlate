import { fileURLToPath } from "node:url";
import { runMigrations } from "./migrate.ts";
import { seedExercises } from "./seed.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

await runMigrations(url, fileURLToPath(new URL("../migrations", import.meta.url)));
await seedExercises(url, fileURLToPath(new URL("../seed", import.meta.url)));
console.log("Migrations and seed data applied.");
