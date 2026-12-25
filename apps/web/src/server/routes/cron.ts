import { createHash, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { runPurge } from "../account-deletion";

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Jobs an outside scheduler triggers, authenticated by a shared secret rather
 * than a session. Each one is off (404) unless its secret is set.
 */
export const cronRoutes = new Hono()
  // Purge accounts past their deletion grace period. Called daily by
  // .github/workflows/account-purge.yml on the hosted instance; the result
  // carries counts only, never who.
  .post("/purge", async (c) => {
    const secret = process.env.PURGE_SECRET?.trim();
    if (!secret) return c.json({ error: "not_found" }, 404);
    const given = c.req.header("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (!timingSafeEqual(digest(given), digest(secret))) return c.json({ error: "unauthorized" }, 401);
    const result = await runPurge("purge endpoint");
    if (!result) return c.json({ error: "purge_failed" }, 500);
    // A failure to purge any account fails the job, so someone looks at the log.
    if (result.failed > 0) return c.json(result, 500);
    return c.json(result, 200);
  });
