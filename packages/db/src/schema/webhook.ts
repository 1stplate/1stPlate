import { index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";

const ts = () => timestamp({ withTimezone: true });

/**
 * A web address the user wants told about changes (workout finished, goal
 * created, …). Requests are signed with `secret`, which is shown once and
 * kept so it can sign. Not synced; deleting removes it and its deliveries.
 */
export const webhook = pgTable(
  "webhook",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    url: text().notNull(),
    /** Event names, or `*` for every event. */
    events: text().array().notNull(),
    secret: text().notNull(),
    /** Failed deliveries in a row. Reset by a success; at the limit the webhook is switched off. */
    failures: integer().notNull().default(0),
    /** Switched off, by the user or after too many failures. */
    disabledAt: ts(),
    createdAt: ts().notNull().defaultNow(),
    updatedAt: ts()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index().on(t.userId)],
);

/** One event to send to one webhook, retried with backoff until it succeeds or runs out of tries. Kept 30 days. */
export const webhookDelivery = pgTable(
  "webhook_delivery",
  {
    id: uuid().primaryKey().defaultRandom(),
    webhookId: uuid()
      .notNull()
      .references(() => webhook.id, { onDelete: "cascade" }),
    event: text().notNull(),
    /** The JSON body, exactly as sent. */
    payload: jsonb().notNull(),
    attempts: integer().notNull().default(0),
    nextAttemptAt: ts(),
    deliveredAt: ts(),
    /** HTTP status of the last attempt, if there was a response. */
    lastStatus: integer(),
    lastError: text(),
    createdAt: ts().notNull().defaultNow(),
  },
  (t) => [index().on(t.webhookId, t.createdAt), index().on(t.nextAttemptAt)],
);
