import { createMiddleware } from "hono/factory";
import { auth } from "../auth";

type Session = typeof auth.$Infer.Session;
export type AuthEnv = { Variables: { user: Session["user"] } };

/** Rejects the request unless it carries a valid session. */
export const requireUser = createMiddleware<AuthEnv>(async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "unauthorized" }, 401);
  c.set("user", session.user);
  await next();
});
