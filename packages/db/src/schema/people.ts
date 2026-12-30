import { sql } from "drizzle-orm";
import { check, index, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { id, syncColumns } from "./_shared.ts";

/** What a client lets their coach see. `ai`: the coach's AI may read it too, except photos. */
export type Shares = { training: boolean; body: boolean; sleep: boolean; food: boolean; mood: boolean; photos: boolean; ai?: boolean };

/** What the person who accepts becomes to the person who invited them. */
export const inviteKind = pgEnum("invite_kind", ["buddy", "coach", "client"]);
export const linkKind = pgEnum("link_kind", ["buddy", "coaching"]);

/** A single-use link that connects two people. Only the token's hash is kept. */
export const personInvite = pgTable(
  "person_invite",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: inviteKind().notNull(),
    tokenHash: text().notNull(),
    /** Set when inviting a coach: what they will see. */
    shares: jsonb().$type<Shares>(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    acceptedAt: timestamp({ withTimezone: true }),
    ...syncColumns,
  },
  (t) => [index().on(t.userId), uniqueIndex().on(t.tokenHash)],
);

/**
 * Two connected people. Coaching: `aId` coaches `bId`, who sets `shares`.
 * Buddies: ids in order, so a pair has one row. Ended = `deletedAt`.
 */
export const personLink = pgTable(
  "person_link",
  {
    id: id(),
    kind: linkKind().notNull(),
    aId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    bId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    shares: jsonb().$type<Shares>(),
    ...syncColumns,
  },
  (t) => [
    uniqueIndex("person_link_live")
      .on(t.kind, t.aId, t.bId)
      .where(sql`${t.deletedAt} is null`),
    index().on(t.aId),
    index().on(t.bId),
    check("person_link_two_people", sql`${t.aId} <> ${t.bId}`),
    check("person_link_shares", sql`(${t.kind} = 'coaching') = (${t.shares} is not null)`),
  ],
);
