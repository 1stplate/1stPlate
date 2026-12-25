import { schema } from "@1stplate/db";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { checkKey, OPENAI_URL, type OwnKey, ownKey } from "../ai";
import { db } from "../db";
import { open, seal } from "../secret-box";
import { urlProblem } from "../webhooks";
import { type AuthEnv, requireUser, sessionOnly } from "./_auth";
import { validate } from "./_validate";

const { aiKey } = schema;

/** Request shapes. */
export const aiKeyInput = z.object({
  provider: z.enum(["anthropic", "openai"]),
  /** Left out: keep the saved key. A local server may need none (""). */
  key: z.string().trim().max(1000).optional(),
  /** OpenAI-compatible servers only, e.g. "http://localhost:11434/v1". Null = OpenAI itself. */
  baseUrl: z.string().trim().max(500).nullable().default(null),
  /** Needed for OpenAI and compatible servers. Null on Anthropic = 1stPlate's defaults. */
  model: z.string().trim().min(1).max(200).nullable().default(null),
});

async function view(userId: string) {
  const [row] = await db.select().from(aiKey).where(eq(aiKey.userId, userId));
  if (!row) return null;
  return {
    provider: row.provider,
    baseUrl: row.baseUrl,
    model: row.model,
    /** The key's last 4 characters; empty when there is no key. */
    hint: row.hint,
    /** False when the key can no longer be read (the server's secret changed): enter it again. */
    readable: row.secret === "" || open(row.secret) !== null,
    updatedAt: row.updatedAt,
  };
}

/** The person's own AI key for the coach and photo scans. The key itself is never sent back. Signed-in people only. */
export const aiKeyRoutes = new Hono<AuthEnv>()
  .use(requireUser, sessionOnly)
  .get("/", async (c) => c.json({ key: await view(c.get("user").id) }, 200))
  // Checks the key with the provider before saving it.
  .put("/", validate("json", aiKeyInput), async (c) => {
    const userId = c.get("user").id;
    const body = c.req.valid("json");
    if (body.provider === "anthropic" && body.baseUrl) return c.json({ error: "invalid_input", detail: "baseUrl is for OpenAI-compatible servers" }, 400);
    if (body.provider === "openai" && !body.model) return c.json({ error: "invalid_input", detail: "model is required" }, 400);
    if (body.baseUrl) {
      const problem = urlProblem(body.baseUrl);
      if (problem) return c.json({ error: "invalid_url", detail: `baseUrl ${problem}` }, 400);
    }

    // Keep the saved key only for the same provider and server.
    let apiKey = body.key;
    if (apiKey === undefined) {
      const saved = await ownKey(userId);
      const same = saved && saved.provider === body.provider && (saved.provider === "anthropic" || saved.baseUrl === (body.baseUrl ?? OPENAI_URL));
      if (!same) return c.json({ error: "invalid_input", detail: "key is required" }, 400);
      apiKey = saved.apiKey;
    }
    if (apiKey === "" && !(body.provider === "openai" && body.baseUrl)) return c.json({ error: "invalid_input", detail: "key is required" }, 400);

    const key: OwnKey =
      body.provider === "anthropic"
        ? { provider: "anthropic", apiKey, model: body.model }
        : { provider: "openai", apiKey, baseUrl: body.baseUrl ?? OPENAI_URL, model: body.model! };
    const failed = await checkKey(key);
    if (failed) return c.json(failed, 422);

    const row = { provider: body.provider, baseUrl: body.baseUrl, model: body.model, secret: apiKey ? seal(apiKey) : "", hint: apiKey.length >= 12 ? apiKey.slice(-4) : "" };
    await db.insert(aiKey).values({ userId, ...row }).onConflictDoUpdate({ target: aiKey.userId, set: { ...row, updatedAt: new Date() } });
    return c.json({ key: await view(userId) }, 200);
  })
  .delete("/", async (c) => {
    await db.delete(aiKey).where(eq(aiKey.userId, c.get("user").id));
    return c.body(null, 204);
  });
