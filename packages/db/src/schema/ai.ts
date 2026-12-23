import { boolean, index, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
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
    /** Read on the person's own key, so it doesn't count toward the daily limit. */
    ownKey: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId, t.createdAt)],
);

/** Whose API the key is for. "openai" also covers OpenAI-compatible servers, through `baseUrl`. */
export const aiProvider = pgEnum("ai_provider", ["anthropic", "openai"]);

/**
 * A person's own AI key, used for the coach and photo scans in place of the
 * instance's. The key is encrypted (see server/secret-box.ts) and never sent back.
 */
export const aiKey = pgTable("ai_key", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  provider: aiProvider().notNull(),
  /** An OpenAI-compatible server, e.g. "http://localhost:11434/v1". Null = the provider's own. */
  baseUrl: text(),
  /** Null = 1stPlate's default for the provider (Anthropic only). */
  model: text(),
  /** The encrypted key. Empty for a local server that needs none. */
  secret: text().notNull(),
  /** The key's last 4 characters, to tell keys apart. */
  hint: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
