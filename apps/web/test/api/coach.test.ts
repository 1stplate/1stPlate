import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";
import { type Client, signUp } from "./client.ts";

/**
 * The AI coach against a stand-in for the Anthropic API that streams scripted
 * replies. The server under test must run with ANTHROPIC_API_KEY set and
 * ANTHROPIC_BASE_URL pointing here (as CI does); without them these tests are skipped.
 */
const stubUrl = new URL(process.env.ANTHROPIC_BASE_URL ?? "http://127.0.0.1:4010");

type Reply = { text?: string; tools?: { name: string; input: unknown }[] };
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

let stub: Server;
let me: Client;
let available = false;
let exerciseId: string;

before(async () => {
  stub = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const request = JSON.parse(body);
      requests.push(request);
      const reply = replies.shift() ?? { text: "Done." };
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
async function send(chatId: string, text: string) {
  const res = await me.raw("POST", `/coach/chats/${chatId}/messages`, { text });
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

async function newChat() {
  const res = await me.call("POST", "/coach/chats");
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
  const chat = await newChat();
  replies = [
    {
      tools: [
        { name: "update_template", input: { id: template.body.id, template: { name: "Push B", exercises: [] } } },
        { name: "update_routine", input: { id: routine.body.id, routine: { name: "Evening", items: [] } } },
        { name: "update_supplement", input: { id: supplement.body.id, supplement: { name: "Creatine HCl", dose: 3, unit: "g" } } },
      ],
    },
    { text: "Changed." },
  ];
  const sent = await send(chat, "Change them");
  const changes = sent.events.filter((e) => e.event === "change").map((e) => e.data.change);
  assert.equal(changes.length, 3);
  for (const c of changes) assert.equal(c.canUndo, true, c.summary);
  assert.equal((await me.call("GET", `/templates/${template.body.id}`)).body.name, "Push B");

  for (const c of changes) assert.equal((await me.call("POST", `/coach/changes/${c.id}/undo`)).status, 200, c.summary);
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
