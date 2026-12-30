import { createServer } from "node:http";

/**
 * A stand-in for the Anthropic API, one for the whole run. The server under
 * test must run with ANTHROPIC_API_KEY set and ANTHROPIC_BASE_URL pointing
 * here (as CI does). It answers from the person's last words, so tests in
 * parallel can share it.
 */
const stubUrl = new URL(process.env.ANTHROPIC_BASE_URL ?? "http://127.0.0.1:4010");

type Block = { text: string } | { tool: string; input: unknown };

type Content = { type: string; text?: string; content?: string };

/** "Draft…": looks up an exercise, then drafts a program with it for the client in the chat. */
function draft(messages: { content: Content[] }[]): Block[] | undefined {
  const words = JSON.stringify(messages);
  if (!/Draft a 4-week program/.test(words)) return;
  const result = messages.at(-1)!.content[0]?.content;
  if (!result) return [{ tool: "search_exercises", input: { query: "bench press", limit: 1 } }];
  if (/^Drafted/.test(result)) return [{ text: "It's ready for you to review." }];
  const exerciseId = /[0-9a-f-]{36}/.exec(result)![0];
  const clientId = /clientId[\\":]+([0-9a-f-]{36})/.exec(words)![1];
  const sessions = [0, 1, 2, 3].map((week) => ({ week, weekday: 0, name: "Upper body", blocks: [{ exerciseId, sets: 3, reps: 8 }] }));
  return [{ tool: "draft_client_program", input: { clientId, program: { name: "Strength base", weeks: 4, sessions } } }];
}

function reply(messages: { content: Content[] }[]): Block[] {
  const drafted = draft(messages);
  if (drafted) return drafted;
  const last = messages.at(-1)!;
  if (last.content[0]?.type === "tool_result") return [{ text: "Logged it. Tap Undo if it's wrong." }];
  const words = last.content.map((b) => b.text ?? "").join(" ");
  if (/feeling/i.test(words)) return [{ tool: "log_mood", input: { day: "2026-12-01", score: 1, note: "Slept well" } }];
  return [{ text: "You trained 3 times this week." }];
}

function sse(blocks: Block[], model: string) {
  const events: [string, unknown][] = [
    ["message_start", { type: "message_start", message: { id: "msg_stub", type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
  ];
  blocks.forEach((b, index) => {
    if ("text" in b) {
      events.push(["content_block_start", { type: "content_block_start", index, content_block: { type: "text", text: "" } }]);
      events.push(["content_block_delta", { type: "content_block_delta", index, delta: { type: "text_delta", text: b.text } }]);
    } else {
      events.push(["content_block_start", { type: "content_block_start", index, content_block: { type: "tool_use", id: `toolu_${crypto.randomUUID()}`, name: b.tool, input: {} } }]);
      events.push(["content_block_delta", { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } }]);
    }
    events.push(["content_block_stop", { type: "content_block_stop", index }]);
  });
  const stop = blocks.some((b) => "tool" in b) ? "tool_use" : "end_turn";
  events.push(["message_delta", { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 1 } }]);
  events.push(["message_stop", { type: "message_stop" }]);
  return events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join("");
}

export default async function globalSetup() {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      // Checking a key before it's saved.
      if (req.method === "GET") {
        res.writeHead(200, { "content-type": "application/json" });
        if (req.url === "/openrouter/models") return res.end(JSON.stringify({ data: [{ id: "~anthropic/claude-sonnet-latest", name: "Claude Sonnet Latest" }, { id: "openai/gpt", name: "GPT" }] }));
        return res.end(JSON.stringify({ data: [], has_more: false, first_id: null, last_id: null }));
      }
      const request = JSON.parse(body);
      if (req.url === "/openrouter/auth/keys") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ key: "sk-or-e2e-own-key-8642" }));
      if (req.url?.startsWith("/openrouter/")) {
        res.writeHead(200, { "content-type": "text/event-stream" });
        return res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: "Hello from OpenRouter." }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(sse(reply(request.messages), request.model));
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(Number(stubUrl.port), stubUrl.hostname, resolve);
  });
  return () => new Promise<void>((resolve) => server.close(() => resolve()));
}
