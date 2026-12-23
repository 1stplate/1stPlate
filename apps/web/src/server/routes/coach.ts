import { schema } from "@1stplate/db";
import { and, asc, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { beginTurn, type ChangeView, changeView, coachAvailable, coachModel, DEFAULT_COACH_MODEL, coachUsedToday, isRunning, runTurn, settleDelete, undoChange } from "../coach";
import { ownKey, providerName } from "../ai";
import { db } from "../db";
import { getPlan } from "../plans";
import { type AuthEnv, requireUser } from "./_auth";
import { validate } from "./_validate";

const { coachChange, coachChat, coachMessage, profile } = schema;

const idParam = z.object({ id: z.uuid() });

/** Request shapes. */
export const coachInput = {
  settings: z.object({ enabled: z.boolean() }),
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

const ownedChat = (userId: string, id: string) => and(eq(coachChat.id, id), eq(coachChat.userId, userId));
const ownedChange = (userId: string, id: string) => and(eq(coachChange.id, id), eq(coachChange.userId, userId));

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
      .where(eq(coachChat.userId, c.get("user").id))
      .orderBy(desc(coachChat.updatedAt));
    return c.json(rows, 200);
  })
  .post("/chats", async (c) => {
    const [row] = await db
      .insert(coachChat)
      .values({ userId: c.get("user").id })
      .returning({ id: coachChat.id, kind: coachChat.kind, title: coachChat.title, createdAt: coachChat.createdAt, updatedAt: coachChat.updatedAt });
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
      .where(ownedChat(c.get("user").id, id));
    if (!chat) return c.json({ error: "not_found" }, 404);
    return c.json({ ...chat, running: isRunning(id), messages: await readChat(id) }, 200);
  })
  // Deletes the chat and its messages for good.
  .delete("/chats/:id", validate("param", idParam), async (c) => {
    const [row] = await db.delete(coachChat).where(ownedChat(c.get("user").id, c.req.valid("param").id)).returning({ id: coachChat.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  })

  // Send a message. The reply streams back as server-sent events: text, tool, change, error, done.
  .post("/chats/:id/messages", validate("param", idParam), validate("json", coachInput.message), async (c) => {
    const user = c.get("user");
    const { id } = c.req.valid("param");
    const [chat] = await db.select({ id: coachChat.id }).from(coachChat).where(ownedChat(user.id, id));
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
      await runTurn({ user, origin, chatId: id, key: own, emit });
      await sending;
    });
  })

  .post("/changes/:id/undo", validate("param", idParam), async (c) => {
    const user = c.get("user");
    const [change] = await db.select().from(coachChange).where(ownedChange(user.id, c.req.valid("param").id));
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
    const [change] = await db.select().from(coachChange).where(ownedChange(user.id, c.req.valid("param").id));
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
    const [change] = await db.select().from(coachChange).where(ownedChange(user.id, c.req.valid("param").id));
    if (!change) return c.json({ error: "not_found" }, 404);
    if (change.status !== "confirm") return c.json({ error: "not_waiting" }, 409);
    const row = await settleDelete(user, new URL(c.req.url).origin, change, false);
    return row ? c.json(changeView(row), 200) : c.json({ error: "not_waiting" }, 409);
  });
