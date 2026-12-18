import { index, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { id } from "./_shared.ts";

/** What a photo was read for: a nutrition label or a plate of food. */
export const aiScanKind = pgEnum("ai_scan_kind", ["label", "meal"]);

/**
 * One photo sent to a vision model. Only counts what was asked, for the daily
 * limit; the photo itself is never stored.
 */
export const aiScan = pgTable(
  "ai_scan",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: aiScanKind().notNull(),
    /** Model that read it, e.g. "claude-haiku-5-5". */
    model: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId, t.createdAt)],
);
