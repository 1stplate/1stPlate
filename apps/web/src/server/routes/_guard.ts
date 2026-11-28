import { createMiddleware } from "hono/factory";
import { adminOrigin } from "@/lib/admin-origin";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const originOf = (url: string | undefined) => {
  try {
    return url ? new URL(url).origin : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Refuses writes that a browser sent from another site (CSRF). The session
 * cookie is ambient, and a body-less or non-JSON POST passes validation
 * wherever every field is optional, so the cookie's SameSite setting must not
 * be the only thing in the way.
 *
 * Browsers say where a request came from (`Sec-Fetch-Site`, `Origin`); only
 * our own pages are let through. Clients that send neither header (scripts,
 * the future mobile app) carry no ambient cookie and are unaffected.
 */
export const sameOriginWrites = createMiddleware(async (c, next) => {
  if (SAFE_METHODS.has(c.req.method)) return next();

  const site = c.req.header("sec-fetch-site");
  if (site === "same-origin" || site === "none") return next();

  const rawOrigin = c.req.header("origin");
  // Neither header: not a browser.
  if (site === undefined && rawOrigin === undefined) return next();

  // Older browsers and plain-http LAN hosts send Origin but no fetch metadata.
  const origin = originOf(rawOrigin);
  if (origin) {
    const own = [originOf(process.env.BETTER_AUTH_URL), adminOrigin()?.origin];
    if (own.includes(origin) || new URL(origin).host === c.req.header("host")) return next();
  }
  return c.json({ error: "cross_origin" }, 403);
});

/**
 * Refuses request bodies over `maxBytes` before they are read, going by the
 * declared length. A body sent without one (chunked) is refused outright:
 * browsers and ordinary HTTP clients always declare it for JSON. Hono's own
 * `bodyLimit` is not used because it rebuilds the Request to count a chunked
 * body, which Next.js's request class does not survive.
 */
export const limitBody = (maxBytes: number) =>
  createMiddleware(async (c, next) => {
    const { headers } = c.req.raw;
    if (headers.has("transfer-encoding")) return c.json({ error: "length_required" }, 411);
    if (Number(headers.get("content-length") ?? 0) > maxBytes) return c.json({ error: "body_too_large" }, 413);
    return next();
  });
