import { pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";

/** Plans in order. Free is the default and never needs a row. */
export const planTier = pgEnum("plan_tier", ["free", "pro", "athlete"]);

/** Where a plan came from: an admin grant, a licence key, or (later) the billing provider. */
export const planSource = pgEnum("plan_source", ["manual", "key", "billing"]);

/**
 * The plan an account is on, when it is not Free. No row means Free, so every
 * account starts there and nothing needs backfilling. A row past `expiresAt`
 * also counts as Free; it is left in place as a record until replaced.
 *
 * Read only through `apps/web/src/server/plans.ts`, which applies expiry and
 * checks licence keys; features ask that module, never this table.
 */
export const plan = pgTable("plan", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  tier: planTier().notNull(),
  source: planSource().notNull(),
  /** Null: no end date. */
  expiresAt: timestamp({ withTimezone: true }),
  /** Why it was granted, e.g. "Beta tester". Admin-facing. */
  note: text(),
  /** The key itself when `source` is "key"; re-verified on every read. */
  licenseKey: text(),
  /** The admin who granted it, as plain text so it outlives their account. Null for keys and billing. */
  grantedById: text(),
  grantedByEmail: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
