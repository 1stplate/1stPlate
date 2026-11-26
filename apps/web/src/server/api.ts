import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { auth } from "./auth";
import { db } from "./db";

type Session = typeof auth.$Infer.Session;

/**
 * The public HTTP API. Everything the web UI does goes through here, so
 * third-party clients and the future mobile app get the same capabilities.
 */
export const api = new Hono<{ Variables: { user: Session["user"] } }>().basePath("/api/v1");

api.get("/health", async (c) => {
  await db.execute(sql`select 1`);
  return c.json({ status: "ok" });
});

// Everything below this line requires a signed-in user.
api.use(async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "unauthorized" }, 401);
  c.set("user", session.user);
  await next();
});

api.get("/me", (c) => {
  const { id, name, email } = c.get("user");
  return c.json({ id, name, email });
});
