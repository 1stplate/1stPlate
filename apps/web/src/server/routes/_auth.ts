import { createMiddleware } from "hono/factory";
import { isAdmin } from "../admin";
import { auth } from "../auth";
import { limitUser } from "./_rate-limit";

type Session = typeof auth.$Infer.Session;
export type AuthEnv = { Variables: { user: Session["user"] } };

/** Rejects the request unless it carries a valid session. */
export const requireUser = createMiddleware<AuthEnv>(async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "unauthorized" }, 401);
  const limited = limitUser(c, session.user.id);
  if (limited) return limited;
  c.set("user", session.user);
  await next();
});

/** Rejects the request unless the signed-in user is the admin. Use after `requireUser`. */
export const requireAdmin = createMiddleware<AuthEnv>(async (c, next) => {
  if (!(await isAdmin(c.get("user")))) return c.json({ error: "forbidden" }, 403);
  await next();
});
