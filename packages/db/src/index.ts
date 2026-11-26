import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index.ts";

export * as schema from "./schema/index.ts";

export function createDb(url: string, options: { max?: number } = {}) {
  const client = postgres(url, options);
  return drizzle({ client, schema, casing: "snake_case" });
}

export type Db = ReturnType<typeof createDb>;
