import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { schema } from "@1stplate/db";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { open } from "./secret-box";
import { outboundDispatcher, urlProblem } from "./webhooks";

const { aiKey } = schema;

export const OPENAI_URL = "https://api.openai.com/v1";
/** OPENROUTER_BASE_URL points tests at a stand-in. */
export const OPENROUTER_URL = process.env.OPENROUTER_BASE_URL?.trim() || "https://openrouter.ai/api/v1";
/** What people start on after signing in with OpenRouter: it always points at the newest Sonnet. */
export const OPENROUTER_MODEL = "~anthropic/claude-sonnet-latest";

/** A person's own key (#166), as the coach and scans use it. */
export type OwnKey =
  | { provider: "anthropic"; apiKey: string; model: string | null }
  | { provider: "openai"; apiKey: string; baseUrl: string; model: string };
export type OpenAiKey = Extract<OwnKey, { provider: "openai" }>;

/** The person's saved key, or null when there is none or it can't be read (BETTER_AUTH_SECRET changed). */
export async function ownKey(userId: string): Promise<OwnKey | null> {
  const [row] = await db.select().from(aiKey).where(eq(aiKey.userId, userId));
  if (!row) return null;
  const apiKey = row.secret === "" ? "" : open(row.secret);
  if (apiKey === null) return null;
  if (row.provider === "anthropic") return { provider: "anthropic", apiKey, model: row.model };
  if (!row.model) return null;
  return { provider: "openai", apiKey, baseUrl: row.baseUrl ?? OPENAI_URL, model: row.model };
}

/** Who a person's data goes to: "Anthropic", "OpenAI", or the host of their own server. */
export const providerName = (key: OwnKey | null) => {
  if (key?.provider !== "openai") return "Anthropic";
  if (key.baseUrl === OPENAI_URL) return "OpenAI";
  if (key.baseUrl === OPENROUTER_URL) return "OpenRouter";
  try {
    return new URL(key.baseUrl).host;
  } catch {
    return key.baseUrl;
  }
};

/** An Anthropic client: the person's key, or this instance's (ANTHROPIC_API_KEY) when `apiKey` is undefined. */
export const anthropicClient = (apiKey: string | undefined, options: { timeout?: number; maxRetries?: number } = {}) =>
  new Anthropic({ ...(apiKey !== undefined && { apiKey }), maxRetries: 2, ...options });

/** A call to an OpenAI-compatible server failed. `status` is the HTTP status, if there was a response. */
export class OpenAiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** A problem with a server address people entered, or null. OpenRouter's is set by the instance, not by them. */
export const serverProblem = (baseUrl: string) => (baseUrl === OPENROUTER_URL ? null : urlProblem(baseUrl));

/** A request to an OpenAI-compatible server. On a shared server, only public addresses. */
export async function openAiFetch(key: OpenAiKey, path: string, body: unknown, timeoutMs: number) {
  // An IP address skips the dispatcher's DNS check, so check the URL itself too.
  const problem = serverProblem(key.baseUrl);
  if (problem) throw new OpenAiError(`URL ${problem}`);
  let res: Response;
  try {
    res = await fetch(`${key.baseUrl.replace(/\/+$/, "")}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", ...(key.apiKey && { authorization: `Bearer ${key.apiKey}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      // A redirect could lead to a private address; it counts as an error below.
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      // @ts-expect-error undici's dispatcher option isn't in the DOM fetch types.
      dispatcher: key.baseUrl === OPENROUTER_URL ? undefined : outboundDispatcher(),
    });
  } catch (err) {
    throw new OpenAiError(err instanceof Error ? (err.cause instanceof Error ? err.cause.message : err.message) : String(err));
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new OpenAiError(`HTTP ${res.status}: ${detail.slice(0, 300)}`, res.status);
  }
  return res;
}

export type ChatPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export type ChatToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type ChatMessage =
  | { role: "system" | "user"; content: string | ChatPart[] }
  | { role: "assistant"; content: string | null; tool_calls?: ChatToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
export type ChatTool = { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } };

/** Claude on OpenRouter only caches the tools and history when asked; other models do it themselves. */
const caching = (key: OpenAiKey) =>
  key.baseUrl === OPENROUTER_URL && key.model.includes("anthropic/") ? { cache_control: { type: "ephemeral" } } : {};

/**
 * One chat completion, streamed: `onText` gets the words as they come. Tool
 * calls arrive in pieces and are put back together.
 */
export async function streamChat(key: OpenAiKey, req: { messages: ChatMessage[]; tools?: ChatTool[] }, onText: (delta: string) => void) {
  const res = await openAiFetch(key, "/chat/completions", { model: key.model, stream: true, ...req, ...caching(key) }, 10 * 60_000);
  if (!res.body) throw new OpenAiError("no response body");
  let text = "";
  let finish: string | null = null;
  const calls: { id: string; name: string; args: string }[] = [];
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let end: number;
    while ((end = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, end).trim();
      buffer = buffer.slice(end + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      const chunk = JSON.parse(data) as {
        error?: { message?: string };
        choices?: { delta?: { content?: string | null; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] }; finish_reason?: string | null }[];
      };
      if (chunk.error) throw new OpenAiError(chunk.error.message ?? "error in stream");
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      if (choice.delta?.content) {
        text += choice.delta.content;
        onText(choice.delta.content);
      }
      for (const tc of choice.delta?.tool_calls ?? []) {
        // Servers that leave out the index send one call at a time; a new id starts the next.
        const last = calls.at(-1);
        const index = tc.index ?? (tc.id && last?.id && last.id !== tc.id ? calls.length : Math.max(calls.length - 1, 0));
        const at = (calls[index] ??= { id: "", name: "", args: "" });
        if (tc.id) at.id = tc.id;
        if (tc.function?.name && !at.name) at.name = tc.function.name;
        if (tc.function?.arguments) at.args += tc.function.arguments;
      }
      if (choice.finish_reason) finish = choice.finish_reason;
    }
  }
  const toolCalls = calls.filter(Boolean).map((c) => ({ ...c, id: c.id || `call_${crypto.randomUUID()}` }));
  return { text, toolCalls, finish };
}

export type KeyProblem = { error: "key_rejected" | "unreachable"; detail: string };

function keyProblem(err: unknown): KeyProblem {
  const status = err instanceof OpenAiError || err instanceof Anthropic.APIError ? err.status : undefined;
  return { error: status === 401 || status === 403 ? "key_rejected" : "unreachable", detail: err instanceof Error ? err.message : String(err) };
}

/** Whether the provider refused because the person's account is out of credit. */
export function outOfCredit(err: unknown) {
  if (!(err instanceof OpenAiError || err instanceof Anthropic.APIError)) return false;
  return err.status === 402 || /credit balance|insufficient_quota|key limit exceeded/i.test(err.message);
}

/** Why a key can't be saved: the provider turned it down, or the server couldn't be reached. Null when it works. */
export async function checkKey(key: OwnKey): Promise<KeyProblem | null> {
  try {
    if (key.provider === "anthropic") await anthropicClient(key.apiKey, { timeout: 15_000, maxRetries: 0 }).models.list({ limit: 1 });
    // OpenRouter lists its models to anyone, so ask about the key itself.
    else await openAiFetch(key, key.baseUrl === OPENROUTER_URL ? "/key" : "/models", undefined, 15_000);
    return null;
  } catch (err) {
    return keyProblem(err);
  }
}

/** `images`: whether it can read photos; null when the provider doesn't say. */
export type ModelOption = { id: string; name: string; images: boolean | null };

type ListedModel = { id: string; name?: string; created?: number; supported_parameters?: string[]; architecture?: { input_modalities?: string[] } };

/** OpenAI also lists models that can't chat. */
const OPENAI_CHAT = /^(gpt|o\d|chatgpt)/;
const OPENAI_OTHER = /audio|realtime|image|tts|transcribe|search|instruct|embedding/;

/** The models a key can use for the coach, best guesses first. */
export async function listModels(key: OwnKey): Promise<ModelOption[] | KeyProblem> {
  try {
    if (key.provider === "anthropic") {
      const page = await anthropicClient(key.apiKey, { timeout: 15_000, maxRetries: 0 }).models.list({ limit: 100 });
      return page.data.map((m) => ({ id: m.id, name: m.display_name, images: null }));
    }
    const res = await openAiFetch(key, "/models", undefined, 15_000);
    const listed = ((await res.json()) as { data?: ListedModel[] }).data ?? [];
    return listed
      .filter((m) => !m.supported_parameters || m.supported_parameters.includes("tools"))
      .filter((m) => !m.id.endsWith(":batch") && (key.baseUrl !== OPENAI_URL || (OPENAI_CHAT.test(m.id) && !OPENAI_OTHER.test(m.id))))
      .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
      .map((m) => ({ id: m.id, name: m.name ?? m.id, images: m.architecture?.input_modalities?.includes("image") ?? null }));
  } catch (err) {
    return keyProblem(err);
  }
}

/** Trade the code from OpenRouter's sign-in for a key on the person's account. Null when the code is no good. */
export async function openRouterKey(code: string, verifier: string): Promise<string | null> {
  const res = await fetch(`${OPENROUTER_URL}/auth/keys`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!res?.ok) return null;
  const body = (await res.json().catch(() => null)) as { key?: unknown } | null;
  return typeof body?.key === "string" && body.key ? body.key : null;
}
