import { pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";

export const unitSystem = pgEnum("unit_system", ["metric", "imperial"]);

/** Per-user preferences. Data is always stored in SI units; this drives display only. */
export const profile = pgTable("profile", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  unitSystem: unitSystem().notNull().default("metric"),
  /** IANA zone, e.g. "Australia/Perth". Decides which calendar day a record belongs to. */
  timezone: text().notNull().default("UTC"),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
