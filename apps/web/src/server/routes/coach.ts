import { schema } from "@1stplate/db";
import { and, asc, desc, eq, notExists } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { beginTurn, type ChangeView, changeView, coachAvailable, coachModel, DEFAULT_COACH_MODEL, coachUsedToday, isRunning, runTurn, settleDelete, undoChange } from "../coach";
import { ownKey, providerName } from "../ai";
import { chatClients, openClient } from "../client-ai";
import { db } from "../db";
import { getPlan } from "../plans";
import { DRAFT_TOOL, readDraft, saveDraft } from "../program-drafts";
import { type AuthEnv, requireUser, sessionOnly } from "./_auth";
import { ApiError } from "./_shared";
import { programInput } from "./programs";
import { validate } from "./_validate";

const { coachChange, coachChat, coachChatClient, coachMessage, profile } = schema;

const idParam = z.object({ id: z.uuid() });

/** Request shapes. */
export const coachInput = {
  settings: z.object({ enabled: z.boolean() }),
  /** `clientId`: a client (from /people) the chat is about. */
  chat: z.object({ clientId: z.uuid().optional() }),
  message: z.object({ text: z.string().trim().min(1).max(4000) }),
};

/** The status the app shows, and the person's own key if they have one. */
async function load(userId: string) {
  const [[prefs], { limits }, used, own] = await Promise.all([
    db.select({ enabled: profile.coachEnabled }).from(profile).where(eq(profile.userId, userId)),
    getPlan(userId),
    coachUsedToday(userId),
    ownKey(userId),
  ]);
  const status = {
    /** The coach can run: this instance has a model set up, or the person has their own key. */
    available: coachAvailable() || own !== null,
    /** The person turned the coach on (it sends their data to the model). */
    enabled: prefs?.enabled ?? false,
    /** The person's own key is used, with no daily limit. */
    ownKey: own !== null,
    model: own ? (own.model ?? DEFAULT_COACH_MODEL) : coachModel(),
    /** Where messages and data go. */
    sentTo: providerName(own),
    /** Messages on this instance's key today. A limit of 0 means the plan doesn't include it. */
    today: { used, limit: limits.coachMessagesPerDay },
  };
  return { status, own };
}

/** The caller's chats. Ones that read a client's data are only for the person signed in, not for tokens. */
const visibleTo = (via: AuthEnv["Variables"]["via"], chatId: PgColumn) =>
  via === "session" ? undefined : notExists(db.select({ id: coachChatClient.chatId }).from(coachChatClient).where(eq(coachChatClient.chatId, chatId)));
const chatsOf = ({ user, via }: AuthEnv["Variables"]) => and(eq(coachChat.userId, user.id), visibleTo(via, coachChat.id));
const ownedChat = (caller: AuthEnv["Variables"], id: string) => and(eq(coachChat.id, id), chatsOf(caller));
const ownedChange = ({ user, via }: AuthEnv["Variables"], id: string) => and(eq(coachChange.id, id), eq(coachChange.userId, user.id), visibleTo(via, coachChange.chatId));
async function findDraft(caller: AuthEnv["Variables"], id: string) {
  const [change] = await db.select().from(coachChange).where(and(ownedChange(caller, id), eq(coachChange.tool, DRAFT_TOOL)));
  if (!change) throw new ApiError(404, "not_found");
  return change;
}

type Shown = { role: "user" | "assistant"; text: string; createdAt: Date; changes: ChangeView[] };

/**
 * A chat as the person sees it: their messages, and the coach's reply to each
 * with the changes it made. Tool calls and results stay hidden.
 */
async function readChat(chatId: string) {
  const [rows, changes] = await Promise.all([
    db
      .select({ role: coachMessage.role, content: coachMessage.content, text: coachMessage.text, createdAt: coachMessage.createdAt })
      .from(coachMessage)
      .where(eq(coachMessage.chatId, chatId))
      .orderBy(asc(coachMessage.createdAt)),
    db.select().from(coachChange).where(eq(coachChange.chatId, chatId)),
  ]);
  const byToolUse = new Map(changes.map((c) => [c.toolUseId, changeView(c)]));
  const shown: Shown[] = [];
  for (const row of rows) {
    if (row.role === "user") {
      if (row.text !== null) shown.push({ role: "user", text: row.text, createdAt: row.createdAt, changes: [] });
      continue;
    }
    let reply = shown.at(-1);
    if (reply?.role !== "assistant") {
      reply = { role: "assistant", text: "", createdAt: row.createdAt, changes: [] };
      shown.push(reply);
    }
    if (row.text) reply.text += (reply.text ? "\n\n" : "") + row.text;
    for (const block of row.content as { type: string; id?: string }[]) {
      const change = block.type === "tool_use" && block.id ? byToolUse.get(block.id) : undefined;
      if (change) reply.changes.push(change);
    }
  }
  return shown;
}

/** The in-app AI coach: settings, chats, and the changes it made. */
export const coachRoutes = new Hono<AuthEnv>()
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  .use(requireUser)
  .get("/", async (c) => c.json((await load(c.get("user").id)).status, 200))
  .put("/", validate("json", coachInput.settings), async (c) => {
    const userId = c.get("user").id;
    const coachEnabled = c.req.valid("json").enabled;
    await db
      .insert(profile)
      .values({ userId, coachEnabled })
      .onConflictDoUpdate({ target: profile.userId, set: { coachEnabled, updatedAt: new Date() } });
    return c.json((await load(userId)).status, 200);
  })

  // Newest first.
  .get("/chats", async (c) => {
    const rows = await db
      .select({ id: coachChat.id, kind: coachChat.kind, title: coachChat.title, createdAt: coachChat.createdAt, updatedAt: coachChat.updatedAt })
      .from(coachChat)
      .where(chatsOf(c.var))
      .orderBy(desc(coachChat.updatedAt));
    return c.json(rows, 200);
  })
  .post("/chats", validate("json", coachInput.chat), async (c) => {
    const userId = c.get("user").id;
    const { clientId } = c.req.valid("json");
    if (clientId && c.get("via") !== "session") return c.json({ error: "session_required" }, 403);
    const row = await db.transaction(async (tx) => {
      const [chat] = await tx
        .insert(coachChat)
        .values({ userId })
        .returning({ id: coachChat.id, kind: coachChat.kind, title: coachChat.title, createdAt: coachChat.createdAt, updatedAt: coachChat.updatedAt });
      if (clientId && !(await openClient(tx, userId, chat.id, clientId))) throw new ApiError(404, "not_found");
      return chat;
    });
    return c.json(row, 201);
  })
  // Deletes every chat for good.
  .delete("/chats", async (c) => {
    await db.delete(coachChat).where(eq(coachChat.userId, c.get("user").id));
    return c.body(null, 204);
  })
  .get("/chats/:id", validate("param", idParam), async (c) => {
    const { id } = c.req.valid("param");
    const [chat] = await db
      .select({ id: coachChat.id, kind: coachChat.kind, title: coachChat.title, createdAt: coachChat.createdAt, updatedAt: coachChat.updatedAt })
      .from(coachChat)
      .where(ownedChat(c.var, id));
    if (!chat) return c.json({ error: "not_found" }, 404);
    return c.json({ ...chat, clients: await chatClients(id), running: isRunning(id), messages: await readChat(id) }, 200);
  })
  // Deletes the chat and its messages for good.
  .delete("/chats/:id", validate("param", idParam), async (c) => {
    const [row] = await db.delete(coachChat).where(ownedChat(c.var, c.req.valid("param").id)).returning({ id: coachChat.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  })

  // Send a message. The reply streams back as server-sent events: text, tool, change, error, done.
  .post("/chats/:id/messages", validate("param", idParam), validate("json", coachInput.message), async (c) => {
    const user = c.get("user");
    const { id } = c.req.valid("param");
    const [chat] = await db.select({ id: coachChat.id }).from(coachChat).where(ownedChat(c.var, id));
    if (!chat) return c.json({ error: "not_found" }, 404);
    const { status: s, own } = await load(user.id);
    if (!s.available) return c.json({ error: "coach_unavailable" }, 503);
    if (!s.enabled) return c.json({ error: "coach_off" }, 403);
    if (!own && s.today.limit === 0) return c.json({ error: "coach_needs_plan" }, 403);

    const begun = await beginTurn({
      userId: user.id,
      chatId: id,
      text: c.req.valid("json").text,
      source: own ? "own_key" : "hosted",
      limit: own ? null : s.today.limit,
    });
    if (begun === "busy") return c.json({ error: "busy" }, 409);
    if (begun === "limit_reached") return c.json({ error: "limit_reached", limit: s.today.limit }, 403);

    const origin = new URL(c.req.url).origin;
    return streamSSE(c, async (stream) => {
      // Events go out in order. If the person leaves, the turn still finishes and is saved.
      let sending = Promise.resolve();
      const emit = (e: Parameters<Parameters<typeof runTurn>[0]["emit"]>[0]) => {
        sending = sending.then(() => stream.writeSSE({ event: e.type, data: JSON.stringify(e) })).catch(() => {});
      };
      await runTurn({ user, origin, chatId: id, key: own, signedIn: c.get("via") === "session", emit });
      await sending;
    });
  })

  // A program the coach's AI drafted for a client, waiting to be assigned (confirm) or discarded (decline).
  .get("/drafts/:id", sessionOnly, validate("param", idParam), async (c) => c.json(await readDraft(await findDraft(c.var, c.req.valid("param").id)), 200))
  .put("/drafts/:id", sessionOnly, validate("param", idParam), validate("json", programInput.content), async (c) => {
    const row = await saveDraft(c.get("user"), await findDraft(c.var, c.req.valid("param").id), c.req.valid("json"));
    if (!row) return c.json({ error: "not_waiting" }, 409);
    return c.json(await readDraft(row), 200);
  })

  .post("/changes/:id/undo", validate("param", idParam), async (c) => {
    const user = c.get("user");
    const [change] = await db.select().from(coachChange).where(ownedChange(c.var, c.req.valid("param").id));
    if (!change) return c.json({ error: "not_found" }, 404);
    if (change.status !== "done" || change.undo === null) return c.json({ error: "cannot_undo" }, 409);
    try {
      const row = await undoChange(user, new URL(c.req.url).origin, change);
      return row ? c.json(changeView(row), 200) : c.json({ error: "cannot_undo" }, 409);
    } catch {
      // Usually because it changed again since.
      return c.json({ error: "undo_failed" }, 409);
    }
  })
  .post("/changes/:id/confirm", validate("param", idParam), async (c) => {
    const user = c.get("user");
    const [change] = await db.select().from(coachChange).where(ownedChange(c.var, c.req.valid("param").id));
    if (!change) return c.json({ error: "not_found" }, 404);
    if (change.status !== "confirm") return c.json({ error: "not_waiting" }, 409);
    try {
      const row = await settleDelete(user, new URL(c.req.url).origin, change, true);
      return row ? c.json(changeView(row), 200) : c.json({ error: "not_waiting" }, 409);
    } catch {
      return c.json({ error: "delete_failed" }, 409);
    }
  })
  .post("/changes/:id/decline", validate("param", idParam), async (c) => {
    const user = c.get("user");
    const [change] = await db.select().from(coachChange).where(ownedChange(c.var, c.req.valid("param").id));
    if (!change) return c.json({ error: "not_found" }, 404);
    if (change.status !== "confirm") return c.json({ error: "not_waiting" }, 409);
    const row = await settleDelete(user, new URL(c.req.url).origin, change, false);
    return row ? c.json(changeView(row), 200) : c.json({ error: "not_waiting" }, 409);
  });
