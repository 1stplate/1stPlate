import { createMiddleware } from "hono/factory";
import { accountState } from "../account-deletion";
import { isAdmin } from "../admin";
import { auth } from "../auth";
import { limitUser } from "./_rate-limit";

type Session = typeof auth.$Infer.Session;
export type AuthEnv = { Variables: { user: Session["user"] } };

/**
 * A valid session. An account past its deletion grace period counts as signed
 * out. With `allowClosed`, a closed account (deleted, still inside the grace
 * period) gets through too; only the restore flow uses that.
 */
const session = (allowClosed: boolean) =>
  createMiddleware<AuthEnv>(async (c, next) => {
    const current = await auth.api.getSession({ headers: c.req.raw.headers });
    const state = current ? accountState(current.user) : "gone";
    if (!current || state === "gone") return c.json({ error: "unauthorized" }, 401);
    const limited = limitUser(c, current.user.id);
    if (limited) return limited;
    // A closed account sees no data, only that it is closed.
    if (state === "closed" && !allowClosed) return c.json({ error: "account_closed" }, 403);
    c.set("user", current.user);
    await next();
  });

/** Rejects the request unless it carries a valid session for an open account. */
export const requireUser = session(false);

/** Like `requireUser`, but also lets a closed account through. For the restore flow only. */
export const requireSession = session(true);

/** Rejects the request unless the signed-in user is the admin. Use after `requireUser`. */
export const requireAdmin = createMiddleware<AuthEnv>(async (c, next) => {
  if (!(await isAdmin(c.get("user")))) return c.json({ error: "forbidden" }, 403);
  await next();
});
