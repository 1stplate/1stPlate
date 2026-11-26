import { createDb } from "@1stplate/db";

// postgres.js connects lazily, so importing this at build time is harmless.
export const db = createDb(process.env.DATABASE_URL ?? "");
