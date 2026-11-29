import { validate as zValidator } from "./_validate";
import { schema } from "@1stplate/db";
import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { newToken } from "../api-tokens";
import { db } from "../db";
import { mcpResource } from "../mcp-config";
import { getPlan } from "../plans";
import { type AuthEnv, requireUser, sessionOnly } from "./_auth";

const { apiToken, oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken } = schema;

/** Most tokens one account may hold. */
const MAX_TOKENS = 20;

const createBody = z.object({
  name: z.string().trim().min(1).max(60),
  /** Null: never expires. */
  expiresInDays: z.number().int().min(1).max(366).nullable(),
});

const DAY = 24 * 60 * 60 * 1000;

/**
 * Personal access tokens and connected AI apps. Signed-in people only: a
 * token can't make or see other tokens.
 */
export const connectionRoutes = new Hono<AuthEnv>()
  .use(requireUser, sessionOnly)
  .get("/", async (c) => {
    const userId = c.get("user").id;
    const plan = await getPlan(userId);
    const tokens = await db
      .select({
        id: apiToken.id,
        name: apiToken.name,
        hint: apiToken.hint,
        createdAt: apiToken.createdAt,
        lastUsedAt: apiToken.lastUsedAt,
        expiresAt: apiToken.expiresAt,
      })
      .from(apiToken)
      .where(eq(apiToken.userId, userId))
      .orderBy(desc(apiToken.createdAt));
    const apps = await db
      .select({ clientId: oauthConsent.clientId, name: oauthClient.name, uri: oauthClient.uri, since: oauthConsent.createdAt })
      .from(oauthConsent)
      .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
      .where(eq(oauthConsent.userId, userId))
      .orderBy(desc(oauthConsent.createdAt));
    const base = process.env.BETTER_AUTH_URL;
    return c.json(
      {
        mcpUrl: base ? new URL("/api/mcp", base).toString() : null,
        /** Whether apps can connect by signing in (OAuth), not only with a token. */
        oauth: mcpResource() !== null,
        /** Whether this account may use the MCP server (Pro and up on the hosted instance). */
        mcpAllowed: plan.limits.mcp,
        tokens,
        apps: apps.map((a) => ({ ...a, name: a.name ?? "Unnamed app" })),
      },
      200,
    );
  })
  .post("/tokens", zValidator("json", createBody), async (c) => {
    const userId = c.get("user").id;
    const { name, expiresInDays } = c.req.valid("json");
    const count = await db.$count(apiToken, eq(apiToken.userId, userId));
    if (count >= MAX_TOKENS) return c.json({ error: "too_many_tokens" }, 409);
    const { token, tokenHash, hint } = newToken();
    const [row] = await db
      .insert(apiToken)
      .values({ userId, name, tokenHash, hint, expiresAt: expiresInDays ? new Date(Date.now() + expiresInDays * DAY) : null })
      .returning({ id: apiToken.id });
    // The only time the token is ever shown.
    return c.json({ id: row.id, token }, 201);
  })
  .delete("/tokens/:id", zValidator("param", z.object({ id: z.uuid() })), async (c) => {
    const { id } = c.req.valid("param");
    const gone = await db
      .delete(apiToken)
      .where(and(eq(apiToken.id, id), eq(apiToken.userId, c.get("user").id)))
      .returning({ id: apiToken.id });
    return gone.length ? c.json({ ok: true }, 200) : c.json({ error: "not_found" }, 404);
  })
  // Disconnect an app: forget the consent and every token it holds for this user.
  // POST with a body: client ids can be URLs, which don't fit in a path segment.
  .post("/apps/disconnect", zValidator("json", z.object({ clientId: z.string().min(1).max(2048) })), async (c) => {
    const { clientId } = c.req.valid("json");
    const userId = c.get("user").id;
    await db.transaction(async (tx) => {
      await tx.delete(oauthAccessToken).where(and(eq(oauthAccessToken.clientId, clientId), eq(oauthAccessToken.userId, userId)));
      await tx.delete(oauthRefreshToken).where(and(eq(oauthRefreshToken.clientId, clientId), eq(oauthRefreshToken.userId, userId)));
      await tx.delete(oauthConsent).where(and(eq(oauthConsent.clientId, clientId), eq(oauthConsent.userId, userId)));
    });
    return c.json({ ok: true }, 200);
  });
