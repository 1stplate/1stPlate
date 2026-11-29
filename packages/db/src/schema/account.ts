import { index, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";

/**
 * An account an admin has put under legal hold: it is never purged while this
 * row exists. The foreign key is `restrict`, so the database itself refuses to
 * delete a held user row, whatever code tries. Everything a user owns hangs
 * off the user row, so the hold covers every table, present and future.
 * Lifting a hold deletes the row; the history is in `account_audit`.
 */
export const legalHold = pgTable("legal_hold", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "restrict" }),
  reason: text().notNull(),
  /** The admin who placed it, as plain text: the record must outlive their account. */
  placedById: text().notNull(),
  placedByEmail: text().notNull(),
  placedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const accountAuditAction = pgEnum("account_audit_action", [
  "deletion_requested",
  "restored",
  "purged",
  "hold_placed",
  "hold_lifted",
  "exported",
  "plan_changed",
  "license_issued",
  "photo_viewed",
  "photo_removed",
  "photo_quarantined",
  "photo_restored",
  "lift_approved",
  "lift_rejected",
]);

/**
 * Append-only log of deletion, legal-hold, plan and photo moderation events. Deliberately not tied to
 * `user` by a foreign key, so it survives the purge: the account is recorded
 * by id and by the email it had at the time.
 */
export const accountAudit = pgTable(
  "account_audit",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text().notNull(),
    userEmail: text().notNull(),
    action: accountAuditAction().notNull(),
    /** Who did it: the user themself, an admin, or null for the scheduled purge. */
    actorId: text(),
    actorEmail: text(),
    reason: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId, t.createdAt), index().on(t.createdAt)],
);
