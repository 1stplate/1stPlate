import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";
import { type Client, origin, signUp } from "./client.ts";

/**
 * The AI coach against a stand-in for the Anthropic API that streams scripted
 * replies. The server under test must run with ANTHROPIC_API_KEY set and
 * ANTHROPIC_BASE_URL pointing here (as CI does); without them these tests are skipped.
 */
const stubUrl = new URL(process.env.ANTHROPIC_BASE_URL ?? "http://127.0.0.1:4010");

type Reply = { before?: () => Promise<unknown>; text?: string; tools?: { name: string; input: unknown }[] };
/** What the stub streams next, one per model call, and the requests it was sent. */
let replies: Reply[] = [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- request bodies are checked with asserts
let requests: any[] = [];

function sse(reply: Reply, model: string) {
  const events: [string, unknown][] = [];
  const content: unknown[] = [];
  events.push(["message_start", { type: "message_start", message: { id: "msg_stub", type: "message", role: "assistant", model, content, stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }]);
  let index = 0;
  if (reply.text) {
    events.push(["content_block_start", { type: "content_block_start", index, content_block: { type: "text", text: "" } }]);
    events.push(["content_block_delta", { type: "content_block_delta", index, delta: { type: "text_delta", text: reply.text } }]);
    events.push(["content_block_stop", { type: "content_block_stop", index }]);
    index++;
  }
  for (const t of reply.tools ?? []) {
    events.push(["content_block_start", { type: "content_block_start", index, content_block: { type: "tool_use", id: `toolu_${crypto.randomUUID()}`, name: t.name, input: {} } }]);
    events.push(["content_block_delta", { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(t.input) } }]);
    events.push(["content_block_stop", { type: "content_block_stop", index }]);
    index++;
  }
  const stop = reply.tools?.length ? "tool_use" : "end_turn";
  events.push(["message_delta", { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 1 } }]);
  events.push(["message_stop", { type: "message_stop" }]);
  return events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join("");
}

/** The same reply as an OpenAI-compatible server streams it: text and tool calls in pieces. */
function openAiSse(reply: Reply) {
  const chunks: unknown[] = [];
  const delta = (d: unknown, finish: string | null = null) => chunks.push({ choices: [{ index: 0, delta: d, finish_reason: finish }] });
  if (reply.text) {
    const half = Math.ceil(reply.text.length / 2);
    delta({ role: "assistant", content: reply.text.slice(0, half) });
    delta({ content: reply.text.slice(half) });
  }
  (reply.tools ?? []).forEach((t, index) => {
    const args = JSON.stringify(t.input);
    delta({ tool_calls: [{ index, id: `call_${index}x${crypto.randomUUID().slice(0, 8)}`, type: "function", function: { name: t.name, arguments: "" } }] });
    delta({ tool_calls: [{ index, function: { arguments: args.slice(0, 5) } }] });
    delta({ tool_calls: [{ index, function: { arguments: args.slice(5) } }] });
  });
  delta({}, reply.tools?.length ? "tool_calls" : "stop");
  return chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
}

const BAD_KEY = "sk-bad-key-000000000000";
const BROKE_KEY = "sk-or-no-credit-0000";
const OPENROUTER_MODELS = [
  { id: "old/chat", name: "Old Chat", created: 1, supported_parameters: ["tools"], architecture: { input_modalities: ["text"] } },
  { id: "new/chat", name: "New Chat", created: 2, supported_parameters: ["tools"], architecture: { input_modalities: ["text", "image"] } },
  { id: "new/chat:batch", name: "New Chat (batch)", created: 2, supported_parameters: ["tools"] },
  { id: "no/tools", name: "No Tools", created: 3, supported_parameters: ["max_tokens"] },
];

/** The API key a request carried, in either header the SDK uses. */
const keyOf = (headers: Record<string, string | undefined>) => headers["x-api-key"] ?? headers.authorization?.replace(/^Bearer /, "");

const VERIFIER = "v".repeat(43);

let stub: Server;
let me: Client;
let available = false;
let exerciseId: string;

before(async () => {
  stub = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", async () => {
      // Checking a key before it's saved.
      if (req.method === "GET") {
        if (req.url === "/openrouter/models") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: OPENROUTER_MODELS }));
        const bad = req.headers["x-api-key"] === BAD_KEY || req.headers.authorization === `Bearer ${BAD_KEY}`;
        res.writeHead(bad ? 401 : 200, { "content-type": "application/json" });
        return res.end(JSON.stringify(bad ? { type: "error", error: { type: "authentication_error", message: "invalid key" } } : { data: [], has_more: false, first_id: null, last_id: null }));
      }
      const request = { ...JSON.parse(body), headers: req.headers };
      if (req.url === "/openrouter/auth/keys") {
        const good = request.code === "good-code" && request.code_challenge_method === "S256" && request.code_verifier === VERIFIER;
        return res.writeHead(good ? 200 : 403, { "content-type": "application/json" }).end(JSON.stringify(good ? { key: "sk-or-own-key-2468" } : { error: "Invalid code" }));
      }
      requests.push(request);
      if (req.headers.authorization === `Bearer ${BROKE_KEY}`) return res.writeHead(402).end("Insufficient credits");
      if (req.url?.startsWith("/v1/openai/") || req.url?.startsWith("/openrouter/")) {
        res.writeHead(200, { "content-type": "text/event-stream" });
        return res.end(openAiSse(replies.shift() ?? { text: "Done." }));
      }
      const reply = replies.shift() ?? { text: "Done." };
      await reply.before?.();
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(sse(reply, request.model));
    });
  });
  await new Promise<void>((resolve) => stub.listen(Number(stubUrl.port), stubUrl.hostname, resolve));
  me = await signUp();
  available = (await me.call("GET", "/coach")).body.available;
  const res = await me.call("GET", "/exercises?q=bench");
  exerciseId = (Array.isArray(res.body) ? res.body : res.body.exercises)[0].id;
});
after(() => stub.close());

/** Send a message and collect the streamed events. */
async function send(chatId: string, text: string, as = me) {
  const res = await as.raw("POST", `/coach/chats/${chatId}/messages`, { text });
  if (res.status !== 200) return { status: res.status, events: [] as { event: string; data: any }[], body: JSON.parse(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any -- checked with asserts
  const events = (await res.text())
    .split("\n\n")
    .filter((chunk) => chunk.includes("event:"))
    .map((chunk) => {
      const event = /event: (.*)/.exec(chunk)![1];
      return { event, data: JSON.parse(/data: (.*)/.exec(chunk)![1]) };
    });
  return { status: 200, events, body: null };
}

async function newChat(as = me) {
  const res = await as.call("POST", "/coach/chats");
  assert.equal(res.status, 201);
  return res.body.id as string;
}

const DAY = "2026-12-01";

test("coach: off until turned on", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  const status = await me.call("GET", "/coach");
  assert.equal(status.body.enabled, false);
  const chat = await newChat();
  assert.equal((await send(chat, "Hi")).status, 403);
  assert.equal((await me.call("PUT", "/coach", { enabled: true })).body.enabled, true);
});

test("coach: logs straight away, and Undo puts it back", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  const chat = await newChat();
  requests = [];
  replies = [{ tools: [{ name: "log_mood", input: { day: DAY, score: 1, note: "fine" } }] }, { text: "Logged your mood." }];
  const sent = await send(chat, "Feeling good today");
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  const change = sent.events.find((e) => e.event === "change")?.data.change;
  assert.ok(change, JSON.stringify(sent.events));
  assert.equal(change.status, "done");
  assert.equal(change.canUndo, true);
  assert.ok(sent.events.some((e) => e.event === "text" && e.data.delta === "Logged your mood."));
  assert.equal(sent.events.at(-1)?.event, "done");
  assert.deepEqual((await me.call("GET", `/mood?from=${DAY}&to=${DAY}`)).body.map((m: { score: number }) => m.score), [1]);

  // What the model was sent: the tools, the context block, then the person's words.
  const first = requests[0];
  assert.equal(first.fallbacks, "default");
  assert.ok(first.tools.some((tool: { name: string; eager_input_streaming: boolean }) => tool.name === "log_mood" && tool.eager_input_streaming));
  assert.match(first.messages[0].content[0].text, /^<context>\nNow: /);
  assert.equal(first.messages[0].content[1].text, "Feeling good today");
  // The second call replays the first reply and the tool result unchanged.
  assert.equal(requests[1].messages.length, 3);
  assert.equal(requests[1].messages[2].content[0].type, "tool_result");

  const undone = await me.call("POST", `/coach/changes/${change.id}/undo`);
  assert.equal(undone.status, 200);
  assert.equal(undone.body.status, "undone");
  assert.deepEqual((await me.call("GET", `/mood?from=${DAY}&to=${DAY}`)).body, []);
  assert.equal((await me.call("POST", `/coach/changes/${change.id}/undo`)).status, 409, "only once");

  // The coach hears about it next turn.
  requests = [];
  await send(chat, "Thanks");
  assert.match(requests[0].messages.at(-1).content[0].text, /The person undid: Log mood: 2026-12-01\./);

  const shown = await me.call("GET", `/coach/chats/${chat}`);
  assert.equal(shown.body.title, "Feeling good today");
  assert.deepEqual(
    shown.body.messages.map((m: { role: string; text: string }) => [m.role, m.text]),
    [
      ["user", "Feeling good today"],
      ["assistant", "Logged your mood."],
      ["user", "Thanks"],
      ["assistant", "Done."],
    ],
  );
  assert.equal(shown.body.messages[1].changes[0].status, "undone");
});

test("coach: deletes wait for the person to confirm", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  await me.call("PUT", `/mood/${DAY}`, { score: -1 });
  const chat = await newChat();
  replies = [{ tools: [{ name: "delete_mood", input: { day: DAY } }] }, { text: "Confirm it in the card." }];
  const sent = await send(chat, "Delete that mood");
  const change = sent.events.find((e) => e.event === "change")!.data.change;
  assert.equal(change.status, "confirm");
  assert.equal((await me.call("GET", `/mood?from=${DAY}&to=${DAY}`)).body.length, 1, "not deleted yet");

  assert.equal((await me.call("POST", `/coach/changes/${change.id}/confirm`)).body.status, "done");
  assert.deepEqual((await me.call("GET", `/mood?from=${DAY}&to=${DAY}`)).body, []);
  assert.equal((await me.call("POST", `/coach/changes/${change.id}/decline`)).status, 409);
});

test("coach: bad tool input goes back to the model, not to the API", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  const chat = await newChat();
  requests = [];
  replies = [{ tools: [{ name: "log_mood", input: { day: DAY, score: 9 } }] }, { text: "Sorry." }];
  const sent = await send(chat, "Mood 9");
  assert.ok(!sent.events.some((e) => e.event === "change"));
  const result = requests[1].messages.at(-1).content[0];
  assert.equal(result.is_error, true);
  assert.match(result.content, /INVALID_INPUT/);
});

test("coach: undoing a replace puts the old version back", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  const template = await me.call("POST", "/templates", { name: "Push", exercises: [{ exerciseId, sets: [{ targetRepsMin: 8, targetRepsMax: 12 }] }] });
  const routine = await me.call("POST", "/routines", { name: "Morning", items: [{ kind: "task", name: "Stretch" }], schedule: { days: [0, 2], time: "07:00" } });
  const supplement = await me.call("POST", "/supplements", { name: "Creatine", dose: 5, unit: "g" });
  const foodId = (await me.call("POST", "/foods", { name: "Beans", energyKcal: 100, proteinKg: 0, carbsKg: 0, fatKg: 0 })).body.id;
  const recipe = async (name: string) => (await me.call("POST", "/recipes", { name, servings: 1, ingredients: [{ foodId, massKg: 0.1 }] })).body.id;
  const [bread, chili] = [await recipe("Bread"), await recipe("Chili")];
  const recipes = async () => (await me.call("GET", "/recipes")).body.map((r: { id: string }) => r.id);
  const chat = await newChat();
  replies = [
    {
      tools: [
        { name: "order_recipes", input: { ids: [chili, bread] } },
        { name: "update_template", input: { id: template.body.id, template: { name: "Push B", exercises: [] } } },
        { name: "update_routine", input: { id: routine.body.id, routine: { name: "Evening", items: [] } } },
        { name: "update_supplement", input: { id: supplement.body.id, supplement: { name: "Creatine HCl", dose: 3, unit: "g" } } },
      ],
    },
    { text: "Changed." },
  ];
  const sent = await send(chat, "Change them");
  const changes = sent.events.filter((e) => e.event === "change").map((e) => e.data.change);
  assert.equal(changes.length, 4);
  assert.deepEqual(await recipes(), [chili, bread]);
  for (const c of changes) assert.equal(c.canUndo, true, c.summary);
  assert.equal((await me.call("GET", `/templates/${template.body.id}`)).body.name, "Push B");

  for (const c of changes) assert.equal((await me.call("POST", `/coach/changes/${c.id}/undo`)).status, 200, c.summary);
  assert.deepEqual(await recipes(), [bread, chili]);
  const t2 = await me.call("GET", `/templates/${template.body.id}`);
  assert.equal(t2.body.name, "Push");
  assert.equal(t2.body.exercises.length, 1);
  assert.equal(t2.body.exercises[0].sets[0].targetRepsMax, 12);
  const r2 = await me.call("GET", `/routines/${routine.body.id}`);
  assert.equal(r2.body.name, "Morning");
  assert.equal(r2.body.items.length, 1);
  const s2 = (await me.call("GET", "/supplements")).body.find((s: { id: string }) => s.id === supplement.body.id);
  assert.equal(s2.name, "Creatine");
  assert.equal(s2.dose, 5);
});

test("coach: chats are in the export and delete for good", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  const exported = await me.raw("GET", "/account/export");
  if (exported.status === 200) {
    const data = await exported.json();
    assert.ok(data.coach.messages.some((m: { text: string }) => m.text === "Feeling good today"));
    assert.ok(!data.coach.messages.some((m: { text: string | null }) => m.text === null), "no tool results");
  }
  const chats = await me.call("GET", "/coach/chats");
  assert.ok(chats.body.length >= 4);
  assert.equal((await me.call("DELETE", `/coach/chats/${chats.body[0].id}`)).status, 204);
  assert.equal((await me.call("GET", `/coach/chats/${chats.body[0].id}`)).status, 404);
  assert.equal((await me.call("DELETE", "/coach/chats")).status, 204);
  assert.deepEqual((await me.call("GET", "/coach/chats")).body, []);
});

test("coach: someone else's chat is not found", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  const other = await signUp();
  const chat = await newChat();
  assert.equal((await other.call("GET", `/coach/chats/${chat}`)).status, 404);
  assert.equal((await other.call("DELETE", `/coach/chats/${chat}`)).status, 404);
});

test("coach: on your own Anthropic key, never shown again", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  const own = await signUp();
  const rejected = await own.call("PUT", "/ai-key", { provider: "anthropic", key: BAD_KEY });
  assert.equal(rejected.status, 422);
  assert.equal(rejected.body.error, "key_rejected");

  const key = "sk-ant-own-coach-key-1234";
  const saved = await own.call("PUT", "/ai-key", { provider: "anthropic", key });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.key.hint, "1234");
  assert.ok(!JSON.stringify(saved.body).includes(key));
  assert.ok(!JSON.stringify((await own.call("GET", "/ai-key")).body).includes(key));
  const exported = await own.raw("GET", "/account/export");
  if (exported.status === 200) assert.ok(!(await exported.text()).includes(key), "not in the export");

  const status = await own.call("PUT", "/coach", { enabled: true });
  assert.equal(status.body.ownKey, true);
  assert.equal(status.body.sentTo, "Anthropic");
  const chat = await newChat(own);
  requests = [];
  replies = [{ text: "Hi." }];
  const sent = await send(chat, "Hello", own);
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.equal(keyOf(requests[0].headers), key);
  assert.equal((await own.call("GET", "/coach")).body.today.used, 0, "own-key messages don't count");

  // Changing only the model keeps the saved key.
  const model = await own.call("PUT", "/ai-key", { provider: "anthropic", model: "claude-opus-5-5" });
  assert.equal(model.status, 200, JSON.stringify(model.body));
  requests = [];
  await send(chat, "Again", own);
  assert.equal(requests[0].model, "claude-opus-5-5");
  assert.equal(keyOf(requests[0].headers), key);

  assert.equal((await own.call("DELETE", "/ai-key")).status, 204);
  assert.equal((await own.call("GET", "/ai-key")).body.key, null);
  assert.equal((await own.call("GET", "/coach")).body.ownKey, false);
});

test("coach: on an OpenAI-compatible server, then back on Anthropic in the same chat", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  const own = await signUp();
  const baseUrl = `${stubUrl.origin}/v1/openai`;
  const saved = await own.call("PUT", "/ai-key", { provider: "openai", key: "sk-oai-own-key-5678", baseUrl, model: "test-model" });
  // The stand-in is on a private address, which a shared server refuses.
  if (saved.status === 400) return assert.equal(saved.body.error, "invalid_url");
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  await own.call("PUT", "/coach", { enabled: true });
  assert.equal((await own.call("GET", "/coach")).body.sentTo, "127.0.0.1:4010");

  const chat = await newChat(own);
  requests = [];
  replies = [{ tools: [{ name: "log_mood", input: { day: DAY, score: 2 } }] }, { text: "Logged your mood." }];
  const sent = await send(chat, "Feeling great", own);
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  const change = sent.events.find((e) => e.event === "change")?.data.change;
  assert.ok(change, JSON.stringify(sent.events));
  assert.equal(sent.events.filter((e) => e.event === "text").map((e) => e.data.delta).join(""), "Logged your mood.");
  assert.deepEqual((await own.call("GET", `/mood?from=${DAY}&to=${DAY}`)).body.map((m: { score: number }) => m.score), [2]);

  const [first, second] = requests;
  assert.equal(first.model, "test-model");
  assert.equal(first.headers.authorization, "Bearer sk-oai-own-key-5678");
  assert.equal(first.messages[0].role, "system");
  assert.ok(first.tools.some((tool: { type: string; function: { name: string } }) => tool.type === "function" && tool.function.name === "log_mood"));
  const call = second.messages.find((m: { role: string }) => m.role === "assistant").tool_calls[0];
  assert.equal(call.function.name, "log_mood");
  assert.deepEqual(JSON.parse(call.function.arguments), { day: DAY, score: 2 });
  assert.equal(second.messages.at(-1).role, "tool");
  assert.equal(second.messages.at(-1).tool_call_id, call.id);

  assert.equal((await own.call("POST", `/coach/changes/${change.id}/undo`)).status, 200);

  // Switch to Anthropic: the same chat goes on, its tool calls in Anthropic's form.
  assert.equal((await own.call("PUT", "/ai-key", { provider: "anthropic", key: "sk-ant-own-coach-key-9999" })).status, 200);
  requests = [];
  replies = [{ text: "Still here." }];
  assert.equal((await send(chat, "Thanks", own)).status, 200);
  const history = requests[0].messages;
  const toolUse = history.flatMap((m: { content: { type: string; id?: string }[] }) => m.content).find((b: { type: string }) => b.type === "tool_use");
  assert.equal(toolUse.id, call.id);
  assert.match(history.at(-1).content[0].text, /The person undid: Log mood/);
});

test("coach: signing in with OpenRouter", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  const own = await signUp();
  const refused = await own.call("POST", "/ai-key/openrouter", { code: "bad-code", verifier: VERIFIER });
  assert.equal(refused.status, 422);
  // The server under test needs OPENROUTER_BASE_URL set to the stand-in, as in CI.
  const signedIn = await own.call("POST", "/ai-key/openrouter", { code: "good-code", verifier: VERIFIER });
  assert.equal(signedIn.status, 200, JSON.stringify(signedIn.body));
  assert.equal(signedIn.body.key.service, "openrouter");
  assert.equal(signedIn.body.key.hint, "2468");
  assert.ok(!JSON.stringify(signedIn.body).includes("sk-or-own-key-2468"));
  const { baseUrl } = signedIn.body.key;

  assert.equal((await own.call("PUT", "/coach", { enabled: true })).body.sentTo, "OpenRouter");
  const chat = await newChat(own);
  requests = [];
  replies = [{ text: "Hi." }];
  assert.equal((await send(chat, "Hello", own)).status, 200);
  assert.equal(requests[0].headers.authorization, "Bearer sk-or-own-key-2468");
  assert.equal(requests[0].model, "~anthropic/claude-sonnet-latest");
  assert.deepEqual(requests[0].cache_control, { type: "ephemeral" });

  // Only models that can use tools, newest first, on the saved key.
  const models = await own.call("POST", "/ai-key/models", { provider: "openai", baseUrl });
  assert.equal(models.status, 200, JSON.stringify(models.body));
  assert.deepEqual(models.body.models, [
    { id: "new/chat", name: "New Chat", images: true },
    { id: "old/chat", name: "Old Chat", images: false },
  ]);

  // Picking a model keeps the key, and signing in again keeps the model.
  assert.equal((await own.call("PUT", "/ai-key", { provider: "openai", baseUrl, model: "new/chat" })).body.key.model, "new/chat");
  assert.equal((await own.call("POST", "/ai-key/openrouter", { code: "good-code", verifier: VERIFIER })).body.key.model, "new/chat");
  requests = [];
  await send(chat, "Again", own);
  assert.equal(requests[0].model, "new/chat");
  assert.equal(requests[0].cache_control, undefined);

  // A pasted key is checked for real, though OpenRouter lists models to anyone.
  assert.equal((await own.call("PUT", "/ai-key", { provider: "openai", key: BAD_KEY, baseUrl, model: "new/chat" })).body.error, "key_rejected");

  assert.equal((await own.call("PUT", "/ai-key", { provider: "openai", key: BROKE_KEY, baseUrl, model: "new/chat" })).status, 200);
  const broke = await send(chat, "Hello?", own);
  assert.equal(broke.events.find((e) => e.event === "error")?.data.error, "own_key_credit");
});

const CLIENT_TOOLS = /^(list_clients|list_client_|get_client_)/;
const toolNames = (request: { tools: { name: string }[] }) => request.tools.map((t) => t.name).filter((n) => CLIENT_TOOLS.test(n));
/** Connects `client` to a new coach whose AI is on. */
async function coaching(shares: Record<string, boolean>) {
  const [coach, client] = await Promise.all([signUp(), signUp()]);
  await coach.call("PUT", "/coach", { enabled: true });
  const invite = (await coach.call("POST", "/people/invites", { kind: "client" })).body;
  const all = { training: false, body: false, sleep: false, food: false, mood: false, photos: false, ...shares };
  const link = await client.call("POST", "/people/invites/accept", { token: invite.url.split("#")[1], shares: all });
  assert.equal(link.status, 201, JSON.stringify(link.body));
  await client.call("POST", "/measurements", { metric: "body_mass", value: 81.25 });
  return { coach, client, id: link.body.id as string, all };
}
/** Runs one tool in a chat and returns its result as the model was sent it. */
async function runInChat(coach: Client, chat: string, name: string, input: unknown) {
  requests = [];
  replies = [{ tools: [{ name, input }] }, { text: "OK." }];
  await send(chat, "How are they doing?", coach);
  return requests[1].messages.at(-1).content[0] as { is_error?: boolean; content: string };
}

test("coach: reads a client only when they allow it, and only what they share", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  const { coach, client, id, all } = await coaching({ training: true, body: true, photos: true });
  const body = { clientId: id, part: "body" };

  // Shared with the coach, but not with their AI.
  let chat = await newChat(coach);
  assert.equal((await runInChat(coach, chat, "list_clients", {})).content, "[]");
  assert.equal((await runInChat(coach, chat, "get_client_records", body)).is_error, true);
  assert.equal((await coach.call("POST", "/coach/chats", { clientId: id })).status, 404);

  // Only the client can turn it on.
  assert.equal((await coach.call("PATCH", `/people/${id}`, { shares: { ...all, ai: true } })).status, 404);
  assert.equal((await client.call("PATCH", `/people/${id}`, { shares: { ...all, ai: true } })).body.shares.ai, true);
  // An app from before the switch existed leaves it alone.
  assert.equal((await client.call("PATCH", `/people/${id}`, { shares: all })).body.shares.ai, true);

  const made = await coach.call("POST", "/coach/chats", { clientId: id });
  assert.equal(made.status, 201);
  chat = made.body.id;
  assert.match((await runInChat(coach, chat, "get_client_records", body)).content, /81\.25/);
  assert.match(requests[0].messages[0].content[0].text, new RegExp(`Clients in this chat: .*${id}`));
  assert.deepEqual(JSON.parse((await runInChat(coach, chat, "list_clients", {})).content), [{ clientId: id, name: "API Test", shares: ["training", "body"] }]);
  assert.deepEqual(JSON.parse((await runInChat(coach, chat, "list_client_workouts", { clientId: id })).content), []);
  // Not shared, and photos never.
  assert.equal((await runInChat(coach, chat, "get_client_records", { clientId: id, part: "sleep" })).is_error, true);
  assert.equal((await runInChat(coach, chat, "get_client_records", { clientId: id, part: "photos" })).is_error, true);

  // The client can't read their coach, and someone else can't use the link.
  const other = await coaching({ training: true, ai: true });
  assert.equal((await runInChat(other.coach, await newChat(other.coach), "get_client_records", body)).is_error, true);
  await client.call("PUT", "/coach", { enabled: true });
  requests = [];
  await send(await newChat(client), "Hi", client);
  assert.deepEqual(toolNames(requests[0]), []);
});

test("coach: tokens can't reach clients or chats about them", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  const { coach, id } = await coaching({ body: true, ai: true });
  const about = (await coach.call("POST", "/coach/chats", { clientId: id })).body.id as string;
  const plain = await newChat(coach);
  const { token } = (await coach.call("POST", "/connections/tokens", { name: "script", expiresInDays: null })).body;
  const asToken = (method: string, path: string, body?: unknown) =>
    fetch(`${origin}/api/v1${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, ...(body !== undefined && { body: JSON.stringify(body) }) });

  assert.deepEqual(((await (await asToken("GET", "/coach/chats")).json()) as { id: string }[]).map((c) => c.id), [plain]);
  assert.equal((await asToken("GET", `/coach/chats/${about}`)).status, 404);
  assert.equal((await asToken("POST", `/coach/chats/${about}/messages`, { text: "Hi" })).status, 404);
  assert.equal((await asToken("POST", "/coach/chats", { clientId: id })).status, 403);
  requests = [];
  replies = [{ tools: [{ name: "get_client_records", input: { clientId: id, part: "body" } }] }, { text: "OK." }];
  await (await asToken("POST", `/coach/chats/${plain}/messages`, { text: "Hi" })).text();
  assert.deepEqual(toolNames(requests[0]), []);
  assert.match(requests[1].messages.at(-1).content[0].content, /No tool named/);
});

test("coach: chats about a client go when they stop sharing", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  const start = { training: true, body: true, photos: true, ai: true };
  const ways: Record<string, (x: Awaited<ReturnType<typeof coaching>>) => Promise<{ status: number }>> = {
    "AI off": ({ client, id, all }) => client.call("PATCH", `/people/${id}`, { shares: { ...all, ai: false } }),
    "a part off": ({ client, id, all }) => client.call("PATCH", `/people/${id}`, { shares: { ...all, body: false } }),
    disconnected: ({ coach, id }) => coach.call("DELETE", `/people/${id}`),
    "account closed": ({ client }) => client.call("POST", "/account/delete", { password: "correct-horse-9" }),
  };
  for (const [name, stop] of Object.entries(ways)) {
    const x = await coaching(start);
    const plain = await newChat(x.coach);
    const chat = await newChat(x.coach);
    await runInChat(x.coach, chat, "get_client_records", { clientId: x.id, part: "body" });
    // The AI can't see photos, so turning them off changes nothing.
    if (name === "AI off") await x.client.call("PATCH", `/people/${x.id}`, { shares: { ...x.all, photos: false } });
    assert.equal((await x.coach.call("GET", `/coach/chats/${chat}`)).status, 200, name);
    assert.ok((await stop(x)).status < 300, name);
    assert.equal((await x.coach.call("GET", `/coach/chats/${chat}`)).status, 404, name);
    assert.equal((await x.coach.call("GET", `/coach/chats/${plain}`)).status, 200, name);
  }

  // In the middle of an answer: nothing of it is kept.
  const x = await coaching(start);
  const chat = await newChat(x.coach);
  replies = [
    { tools: [{ name: "get_client_records", input: { clientId: x.id, part: "body" } }] },
    { before: () => x.client.call("PATCH", `/people/${x.id}`, { shares: { ...x.all, ai: false } }), text: "They weigh 81." },
  ];
  assert.equal((await send(chat, "How are they?", x.coach)).events.at(-1)?.event, "error");
  assert.equal((await x.coach.call("GET", `/coach/chats/${chat}`)).status, 404);
});

test("coach: drafts a program for a client, who sees it once it's assigned", async (t) => {
  if (!available) return t.skip("ANTHROPIC_API_KEY not set on the server");
  const { coach, client, id } = await coaching({ training: true, ai: true });
  const chat = await newChat(coach);
  const program = (name: string, extra = {}) => ({
    name,
    weeks: 2,
    startDay: "2027-01-06",
    sessions: [
      { week: 1, weekday: 0, name: "Bench 2", blocks: [{ exerciseId, sets: 3, reps: 5 }] },
      { week: 0, weekday: 0, name: "Bench 1", blocks: [{ exerciseId, sets: 3, reps: 5, percent: 0.7 }] },
    ],
    ...extra,
  });
  const cards = async () => (await coach.call("GET", `/coach/chats/${chat}`)).body.messages.flatMap((m: { changes: unknown[] }) => m.changes) as { id: string; status: string; summary: string }[];
  const theirs = async () => (await client.call("GET", "/programs")).body as { id: string; name: string }[];

  // A problem goes back to the AI, and nothing is saved.
  const bad = await runInChat(coach, chat, "draft_client_program", { clientId: id, program: program("Bad", { sessions: [{ week: 0, weekday: 0, name: "X", blocks: [{ exerciseId: crypto.randomUUID() }] }] }) });
  assert.equal(bad.is_error, true);
  assert.deepEqual(await cards(), []);

  assert.match((await runInChat(coach, chat, "draft_client_program", { clientId: id, program: program("First") })).content, /not assigned/);
  await runInChat(coach, chat, "draft_client_program", { clientId: id, program: program("Bench block") });
  // The second takes the first one's place, and the client has neither.
  assert.deepEqual((await cards()).map((c) => [c.summary, c.status]), [["Program for API Test: First", "declined"], ["Program for API Test: Bench block", "confirm"]]);
  assert.deepEqual(await theirs(), []);

  const [old, card] = await cards();
  const draft = (await coach.call("GET", `/coach/drafts/${card.id}`)).body;
  assert.equal(draft.program.startDay, "2027-01-04");
  assert.deepEqual(draft.program.sessions.map((s: { name: string }) => s.name), ["Bench 1", "Bench 2"]);
  assert.ok(draft.program.sessions[0].blocks[0].name);

  // The coach edits it, and the AI sees the edit.
  const body = { name: "Edited block", weeks: 2, startDay: draft.program.startDay, sessions: draft.program.sessions.map((s: { id: string; week: number; weekday: number; name: string }) => ({ id: s.id, week: s.week, weekday: s.weekday, name: s.name, blocks: [{ exerciseId, sets: 4, reps: 6 }] })) };
  assert.equal((await coach.call("PUT", `/coach/drafts/${card.id}`, body)).status, 200);
  assert.equal((await coach.call("PUT", `/coach/drafts/${old.id}`, body)).status, 409);
  assert.match((await runInChat(coach, chat, "get_program_draft", {})).content, /Edited block/);
  assert.match(JSON.stringify(requests[0].messages.at(-1)), /edited the draft: Program for API Test: Edited block/);

  // Only the coach, signed in, can reach it.
  assert.equal((await client.call("GET", `/coach/drafts/${card.id}`)).status, 404);
  assert.equal((await client.call("POST", `/coach/changes/${card.id}/confirm`)).status, 404);
  const { token } = (await coach.call("POST", "/connections/tokens", { name: "script", expiresInDays: null })).body;
  const asToken = (method: string, path: string) => fetch(`${origin}/api/v1${path}`, { method, headers: { authorization: `Bearer ${token}` } });
  assert.equal((await asToken("GET", `/coach/drafts/${card.id}`)).status, 403);
  assert.equal((await asToken("POST", `/coach/changes/${card.id}/confirm`)).status, 404);
  assert.deepEqual(await theirs(), []);

  assert.equal((await coach.call("POST", `/coach/changes/${card.id}/confirm`)).body.status, "done");
  assert.equal((await coach.call("POST", `/coach/changes/${card.id}/confirm`)).status, 409);
  assert.deepEqual((await theirs()).map((p) => p.name), ["Edited block"]);
  const got = (await client.call("GET", `/programs/${(await theirs())[0].id}`)).body;
  assert.equal(got.coach, "API Test");
  assert.equal(got.sessions[0].blocks[0].sets, 4);

  // Without training shared, there is nothing to draft for.
  const other = await coaching({ body: true, ai: true });
  assert.equal((await runInChat(other.coach, await newChat(other.coach), "draft_client_program", { clientId: other.id, program: program("No") })).is_error, true);
});
