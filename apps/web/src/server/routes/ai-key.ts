import { schema } from "@1stplate/db";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { checkKey, listModels, OPENAI_URL, OPENROUTER_MODEL, OPENROUTER_URL, openRouterKey, type OwnKey, ownKey, serverProblem } from "../ai";
import { db } from "../db";
import { open, seal } from "../secret-box";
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
export const aiModelsInput = aiKeyInput.omit({ model: true });
export const openRouterInput = z.object({ code: z.string().min(1).max(500), verifier: z.string().min(43).max(128) });

type Service = "anthropic" | "openai" | "openrouter" | "other";
const serviceOf = (row: { provider: "anthropic" | "openai"; baseUrl: string | null }): Service =>
  row.provider === "anthropic" ? "anthropic" : !row.baseUrl ? "openai" : row.baseUrl === OPENROUTER_URL ? "openrouter" : "other";

async function view(userId: string) {
  const [row] = await db.select().from(aiKey).where(eq(aiKey.userId, userId));
  if (!row) return null;
  return {
    service: serviceOf(row),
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

type Problem = { error: string; detail: string };

/** The key a request is about: the one it carries, or the saved one for the same provider and server. */
async function requestedKey(userId: string, body: z.infer<typeof aiModelsInput>, model: string | null): Promise<OwnKey | Problem> {
  if (body.provider === "anthropic" && body.baseUrl) return { error: "invalid_input", detail: "baseUrl is for OpenAI-compatible servers" };
  if (body.baseUrl) {
    const problem = serverProblem(body.baseUrl);
    if (problem) return { error: "invalid_url", detail: `baseUrl ${problem}` };
  }
  const baseUrl = body.baseUrl ?? OPENAI_URL;
  let apiKey = body.key;
  if (apiKey === undefined) {
    const saved = await ownKey(userId);
    const same = saved && saved.provider === body.provider && (saved.provider === "anthropic" || saved.baseUrl === baseUrl);
    if (!same) return { error: "invalid_input", detail: "key is required" };
    apiKey = saved.apiKey;
  }
  if (apiKey === "" && !(body.provider === "openai" && body.baseUrl)) return { error: "invalid_input", detail: "key is required" };
  return body.provider === "anthropic" ? { provider: "anthropic", apiKey, model } : { provider: "openai", apiKey, baseUrl, model: model ?? "" };
}

async function saveKey(userId: string, key: OwnKey) {
  const { apiKey } = key;
  const row = {
    provider: key.provider,
    baseUrl: key.provider === "openai" && key.baseUrl !== OPENAI_URL ? key.baseUrl : null,
    model: key.model,
    secret: apiKey ? seal(apiKey) : "",
    hint: apiKey.length >= 12 ? apiKey.slice(-4) : "",
  };
  await db.insert(aiKey).values({ userId, ...row }).onConflictDoUpdate({ target: aiKey.userId, set: { ...row, updatedAt: new Date() } });
  return { key: await view(userId) };
}

/** The person's own AI key for the coach and photo scans. The key itself is never sent back. Signed-in people only. */
export const aiKeyRoutes = new Hono<AuthEnv>()
  .use(requireUser, sessionOnly)
  .get("/", async (c) => c.json({ key: await view(c.get("user").id) }, 200))
  // Checks the key with the provider before saving it.
  .put("/", validate("json", aiKeyInput), async (c) => {
    const userId = c.get("user").id;
    const body = c.req.valid("json");
    if (body.provider === "openai" && !body.model) return c.json({ error: "invalid_input", detail: "model is required" }, 400);
    const key = await requestedKey(userId, body, body.model);
    if ("error" in key) return c.json(key, 400);
    const failed = await checkKey(key);
    if (failed) return c.json(failed, 422);
    return c.json(await saveKey(userId, key), 200);
  })
  // The models a key can use, before or after it is saved.
  .post("/models", validate("json", aiModelsInput), async (c) => {
    const key = await requestedKey(c.get("user").id, c.req.valid("json"), null);
    if ("error" in key) return c.json(key, 400);
    const models = await listModels(key);
    return Array.isArray(models) ? c.json({ models }, 200) : c.json(models, 422);
  })
  // The end of signing in with OpenRouter. The app made the verifier and sent its hash along.
  .post("/openrouter", validate("json", openRouterInput), async (c) => {
    const userId = c.get("user").id;
    const { code, verifier } = c.req.valid("json");
    const apiKey = await openRouterKey(code, verifier);
    if (!apiKey) return c.json({ error: "sign_in_failed", detail: "OpenRouter didn't accept the code" }, 422);
    // Signing in again keeps the model they picked.
    const saved = await ownKey(userId);
    const model = saved?.provider === "openai" && saved.baseUrl === OPENROUTER_URL ? saved.model : OPENROUTER_MODEL;
    return c.json(await saveKey(userId, { provider: "openai", apiKey, baseUrl: OPENROUTER_URL, model }), 200);
  })
  .delete("/", async (c) => {
    await db.delete(aiKey).where(eq(aiKey.userId, c.get("user").id));
    return c.body(null, 204);
  });
