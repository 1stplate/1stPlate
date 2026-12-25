import { schema } from "@1stplate/db";
import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db";
import { EVENT_NAMES, newSecret, ping, urlProblem } from "../webhooks";
import { type AuthEnv, requireUser, sessionOnly } from "./_auth";
import { validate as zValidator } from "./_validate";

const { webhook, webhookDelivery } = schema;

/** Most webhooks one account may have. */
const MAX_WEBHOOKS = 10;

const url = z.url().max(2048);
const events = z.array(z.enum([...EVENT_NAMES, "*"])).min(1).max(EVENT_NAMES.length + 1);
const createBody = z.object({ url, events });
const patchBody = z.object({ url: url.optional(), events: events.optional(), enabled: z.boolean().optional() });
const idParam = z.object({ id: z.uuid() });

const columns = {
  id: webhook.id,
  url: webhook.url,
  events: webhook.events,
  failures: webhook.failures,
  disabledAt: webhook.disabledAt,
  createdAt: webhook.createdAt,
};
const ownedBy = (userId: string, id: string) => and(eq(webhook.id, id), eq(webhook.userId, userId));

/**
 * Web addresses told about changes, signed with a secret shown once. Signed-in
 * people only: a webhook would outlive the token that added it.
 */
export const webhookRoutes = new Hono<AuthEnv>()
  .use(requireUser, sessionOnly)
  .get("/", async (c) => {
    const rows = await db.select(columns).from(webhook).where(eq(webhook.userId, c.get("user").id)).orderBy(desc(webhook.createdAt));
    return c.json(rows, 200);
  })
  .post("/", zValidator("json", createBody), async (c) => {
    const userId = c.get("user").id;
    const body = c.req.valid("json");
    const problem = urlProblem(body.url);
    if (problem) return c.json({ error: "bad_url", message: problem }, 400);
    if ((await db.$count(webhook, eq(webhook.userId, userId))) >= MAX_WEBHOOKS) return c.json({ error: "too_many_webhooks" }, 409);
    const secret = newSecret();
    const [row] = await db.insert(webhook).values({ userId, url: body.url, events: body.events, secret }).returning(columns);
    // The only time the secret is shown.
    return c.json({ ...row, secret }, 201);
  })
  .patch("/:id", zValidator("param", idParam), zValidator("json", patchBody), async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    if (body.url) {
      const problem = urlProblem(body.url);
      if (problem) return c.json({ error: "bad_url", message: problem }, 400);
    }
    const [row] = await db
      .update(webhook)
      .set({
        ...(body.url && { url: body.url }),
        ...(body.events && { events: body.events }),
        // Switching it back on starts the failure count again.
        ...(body.enabled !== undefined && { disabledAt: body.enabled ? null : new Date(), failures: 0 }),
      })
      .where(ownedBy(c.get("user").id, id))
      .returning(columns);
    return row ? c.json(row, 200) : c.json({ error: "not_found" }, 404);
  })
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const { id } = c.req.valid("param");
    const gone = await db.delete(webhook).where(ownedBy(c.get("user").id, id)).returning({ id: webhook.id });
    return gone.length ? c.json({ ok: true }, 200) : c.json({ error: "not_found" }, 404);
  })
  // Sends a ping now and answers with how it went.
  .post("/:id/test", zValidator("param", idParam), async (c) => {
    const { id } = c.req.valid("param");
    const [row] = await db.select({ id: webhook.id }).from(webhook).where(ownedBy(c.get("user").id, id));
    if (!row) return c.json({ error: "not_found" }, 404);
    const result = await ping(id);
    return c.json({ delivered: Boolean(result?.deliveredAt), status: result?.lastStatus ?? null, error: result?.lastError ?? null }, 200);
  })
  .get("/:id/deliveries", zValidator("param", idParam), async (c) => {
    const { id } = c.req.valid("param");
    const [row] = await db.select({ id: webhook.id }).from(webhook).where(ownedBy(c.get("user").id, id));
    if (!row) return c.json({ error: "not_found" }, 404);
    const rows = await db
      .select({
        id: webhookDelivery.id,
        event: webhookDelivery.event,
        attempts: webhookDelivery.attempts,
        deliveredAt: webhookDelivery.deliveredAt,
        nextAttemptAt: webhookDelivery.nextAttemptAt,
        lastStatus: webhookDelivery.lastStatus,
        lastError: webhookDelivery.lastError,
        createdAt: webhookDelivery.createdAt,
      })
      .from(webhookDelivery)
      .where(eq(webhookDelivery.webhookId, id))
      .orderBy(desc(webhookDelivery.createdAt))
      .limit(20);
    return c.json(rows, 200);
  });
