import { boolean, index, jsonb, pgEnum, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { id, syncColumns } from "./_shared.ts";
import { personLink } from "./people.ts";

/** What started a chat: the person, a goal going off track, or the weekly review. */
export const coachChatKind = pgEnum("coach_chat_kind", ["chat", "goal_check_in", "weekly_review"]);

/**
 * A conversation with the in-app AI coach. Deleting one removes it and its
 * messages for good (not a soft delete): chats can hold anything the person typed.
 */
export const coachChat = pgTable(
  "coach_chat",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: coachChatKind().notNull().default("chat"),
    /** From the first message; null until then. */
    title: text(),
    ...syncColumns,
  },
  (t) => [index().on(t.userId, t.updatedAt)],
);

export const coachRole = pgEnum("coach_role", ["user", "assistant"]);

/** Whose AI answered: this instance's key (counts toward the daily limit) or the person's own. */
export const coachSource = pgEnum("coach_source", ["hosted", "own_key"]);

/**
 * One turn, stored exactly as sent to or received from the model, so the
 * conversation can be replayed unchanged. `text` is what the person sees.
 */
export const coachMessage = pgTable(
  "coach_message",
  {
    id: id(),
    chatId: uuid()
      .notNull()
      .references(() => coachChat.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: coachRole().notNull(),
    /** Model content blocks: text, tool calls and results, thinking. */
    content: jsonb().notNull(),
    /** The person's words (user) or the coach's reply (assistant); null for tool results. */
    text: text(),
    /** On the person's messages: which AI answered. */
    source: coachSource(),
    /** On replies: the model that wrote it. */
    model: text(),
    ...syncColumns,
  },
  (t) => [index().on(t.chatId, t.createdAt), index().on(t.userId, t.createdAt)],
);

/**
 * done: made, and maybe undoable. undone: put back. confirm: a delete waiting
 * for the person. declined: a delete they said no to.
 */
export const coachChangeStatus = pgEnum("coach_change_status", ["done", "undone", "confirm", "declined"]);

/**
 * A change the coach made (or wants to make) to the person's data, with the
 * API calls that undo it. Calls are `{ method, path, body }` against /api/v1.
 */
export const coachChange = pgTable(
  "coach_change",
  {
    id: id(),
    chatId: uuid()
      .notNull()
      .references(() => coachChat.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The model's tool call this came from. */
    toolUseId: text().notNull(),
    tool: text().notNull(),
    /** What changed, for the change card, e.g. "Log food: Eggs". */
    summary: text().notNull(),
    status: coachChangeStatus().notNull(),
    /** For a delete waiting to be confirmed: the tool call that makes it, `{ tool, args }`. */
    apply: jsonb(),
    /** The calls that undo it; null when it can't be undone. */
    undo: jsonb(),
    /** False after the person undoes, confirms or declines it, until the coach is told on its next turn. */
    told: boolean().notNull().default(true),
    ...syncColumns,
  },
  (t) => [index().on(t.chatId)],
);

/**
 * A client whose data the AI read in one of their coach's chats. Written
 * before anything is read, so the chat can be deleted when they stop sharing.
 */
export const coachChatClient = pgTable(
  "coach_chat_client",
  {
    chatId: uuid()
      .notNull()
      .references(() => coachChat.id, { onDelete: "cascade" }),
    linkId: uuid()
      .notNull()
      .references(() => personLink.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.chatId, t.linkId] }), index().on(t.linkId)],
);
