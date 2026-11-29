import { createMiddleware } from "hono/factory";
import { accountState } from "../account-deletion";
import { isAdmin } from "../admin";
import { bearerOf, userForToken } from "../api-tokens";
import { auth } from "../auth";
import { limitUser } from "./_rate-limit";

type Session = typeof auth.$Infer.Session;
type User = Session["user"];
/** `via`: how the caller signed in. Token callers can't manage the account itself. */
export type AuthEnv = { Variables: { user: User; via: "session" | "token" } };

/**
 * Requests the MCP server makes to this API on a user's behalf. Keyed by the
 * Request object itself, which only server code can hold, so nothing from
 * outside can claim to be one.
 */
const internal = new WeakMap<Request, User>();

/** Marks a request built by the MCP server as coming from `user`. */
export function asUser(request: Request, user: User) {
  internal.set(request, user);
  return request;
}

/** Who a request is from: an internal MCP call, a personal access token, or a session cookie. */
async function callerOf(request: Request): Promise<{ user: User; via: "session" | "token" } | null> {
  const inside = internal.get(request);
  if (inside) return { user: inside, via: "token" };
  const bearer = bearerOf(request.headers);
  if (bearer) {
    const user = await userForToken(bearer);
    return user ? { user, via: "token" } : null;
  }
  const current = await auth.api.getSession({ headers: request.headers });
  return current ? { user: current.user, via: "session" } : null;
}

/**
 * A valid session. An account past its deletion grace period counts as signed
 * out. With `allowClosed`, a closed account (deleted, still inside the grace
 * period) gets through too; only the restore flow uses that.
 */
const session = (allowClosed: boolean) =>
  createMiddleware<AuthEnv>(async (c, next) => {
    const current = await callerOf(c.req.raw);
    const state = current ? accountState(current.user) : "gone";
    if (!current || state === "gone") return c.json({ error: "unauthorized" }, 401);
    const limited = limitUser(c, current.user.id);
    if (limited) return limited;
    // A closed account sees no data, only that it is closed.
    if (state === "closed" && !allowClosed) return c.json({ error: "account_closed" }, 403);
    c.set("user", current.user);
    c.set("via", current.via);
    await next();
  });

/** Rejects the request unless it carries a valid session for an open account. */
export const requireUser = session(false);

/** Like `requireUser`, but also lets a closed account through. For the restore flow only. */
export const requireSession = session(true);

/**
 * Rejects token callers (scripts, MCP clients). For managing the account and
 * its tokens, which needs the person signed in. Use after `requireUser`.
 */
export const sessionOnly = createMiddleware<AuthEnv>(async (c, next) => {
  if (c.get("via") !== "session") return c.json({ error: "session_required" }, 403);
  await next();
});

/** Rejects the request unless the signed-in user is the admin. Use after `requireUser`. */
export const requireAdmin = createMiddleware<AuthEnv>(async (c, next) => {
  if (!(await isAdmin(c.get("user")))) return c.json({ error: "forbidden" }, 403);
  await next();
});
