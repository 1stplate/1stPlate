import type { Context } from "hono";
import { createMiddleware } from "hono/factory";

/**
 * Request limits for the API. They are deliberately generous: the aim is to
 * stop a runaway script or a flood from one place, not to shape normal use.
 * Sign-in and the other auth routes have their own, stricter limits in Better
 * Auth.
 *
 * Counters live in this process's memory, which fits one app container. With
 * several instances each would count on its own, so the effective limit is
 * multiplied by their number.
 */
const WINDOW_MS = 60_000;
/** Per signed-in account. */
export const USER_LIMIT = 600;
/** Per client address, signed in or not. Higher, since households and offices share one. */
export const ADDRESS_LIMIT = 1200;

/** Past this many live counters the oldest are dropped, so the map cannot grow without bound. */
const MAX_COUNTERS = 100_000;

type Counter = { count: number; resetAt: number };

export function limiter(max: number, windowMs = WINDOW_MS) {
  const counters = new Map<string, Counter>();
  let nextSweep = 0;

  /** Count one request. Returns 0 if it may go ahead, else the seconds until it may. */
  return (key: string, now = Date.now()) => {
    if (now >= nextSweep || counters.size > MAX_COUNTERS) {
      for (const [k, c] of counters) if (now >= c.resetAt) counters.delete(k);
      for (const k of counters.keys()) {
        if (counters.size <= MAX_COUNTERS) break;
        counters.delete(k);
      }
      nextSweep = now + windowMs;
    }
    let counter = counters.get(key);
    if (!counter || now >= counter.resetAt) {
      counter = { count: 0, resetAt: now + windowMs };
      counters.set(key, counter);
    }
    counter.count += 1;
    return counter.count > max ? Math.ceil((counter.resetAt - now) / 1000) : 0;
  };
}

const byUser = limiter(USER_LIMIT);
const byAddress = limiter(ADDRESS_LIMIT);

const tooMany = (c: Context, retryAfter: number) =>
  c.json({ error: "rate_limited" }, 429, { "Retry-After": String(retryAfter) });

/**
 * The visitor's address, from the header the proxy sets (CLIENT_IP_HEADER, see
 * `server/auth.ts`) or an X-Forwarded-For with a single value. Undefined when
 * neither can be trusted; a made-up bucket shared by everyone would let one
 * visitor use up the limit for all.
 */
export function clientAddress(headers: Headers) {
  const named = process.env.CLIENT_IP_HEADER?.trim().toLowerCase();
  const value = headers.get(named || "x-forwarded-for")?.trim();
  if (!value || value.includes(",") || value.length > 64) return undefined;
  return value;
}

/** Limits requests per client address. Skipped when the address is unknown. */
export const limitByAddress = createMiddleware(async (c, next) => {
  const address = clientAddress(c.req.raw.headers);
  const wait = address ? byAddress(address) : 0;
  if (wait) return tooMany(c, wait);
  await next();
});

/** Counts a request against a signed-in account. Returns a 429 response when over the limit. */
export function limitUser(c: Context, userId: string) {
  const wait = byUser(userId);
  return wait ? tooMany(c, wait) : undefined;
}
