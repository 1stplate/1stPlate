import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { signUp } from "./sign-up";

/**
 * The Coach area against a stand-in for the Anthropic API. The server under
 * test must run with ANTHROPIC_API_KEY set and ANTHROPIC_BASE_URL pointing
 * here (as CI does). The stand-in answers from the person's last words, so
 * runs in parallel can share one.
 */
const stubUrl = new URL(process.env.ANTHROPIC_BASE_URL ?? "http://127.0.0.1:4010");

type Block = { text: string } | { tool: string; input: unknown };

function reply(messages: { content: { type: string; text?: string }[] }[]): Block[] {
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

let stub: Server | undefined;

test.beforeAll(async () => {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      // Checking a key before it's saved.
      if (req.method === "GET") {
        res.writeHead(200, { "content-type": "application/json" });
        return res.end(JSON.stringify({ data: [], has_more: false, first_id: null, last_id: null }));
      }
      const request = JSON.parse(body);
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(sse(reply(request.messages), request.model));
    });
  });
  // Another worker may have started it already.
  await new Promise<void>((resolve) => {
    server.once("error", () => resolve());
    server.listen(Number(stubUrl.port), stubUrl.hostname, () => {
      stub = server;
      resolve();
    });
  });
});
test.afterAll(() => stub?.close());

test.beforeEach(async ({ context, baseURL }) => signUp(context, baseURL!));

test("turn on the coach, log a mood by chat, and undo it", async ({ page }) => {
  await page.goto("/coach");
  const turnOn = page.getByRole("button", { name: "Turn on the coach" });
  await turnOn.or(page.getByText("isn't set up on this server")).waitFor();
  test.skip(!(await turnOn.isVisible()), "the server has no AI key");

  await page.getByRole("button", { name: "Turn on the coach" }).click();
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(page).toHaveURL(/\/coach\/[0-9a-f-]+$/);

  await page.getByRole("textbox", { name: "Message" }).fill("Feeling good, slept well");
  await page.getByRole("button", { name: "Send" }).click();

  const card = page.getByRole("list", { name: "Changes" }).getByRole("listitem");
  await expect(card).toContainText("Log mood: 2026-12-01");
  await expect(page.getByText("Logged it. Tap Undo if it's wrong.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Feeling good, slept well" })).toBeVisible();

  await card.getByRole("button", { name: "Undo" }).click();
  await expect(card).toContainText("Undone");

  // The chat is listed on the Coach page.
  await page.getByRole("link", { name: "← Coach" }).click();
  await expect(page.getByRole("link", { name: /Feeling good, slept well/ })).toBeVisible();
});

test("use your own AI key", async ({ page }) => {
  await page.goto("/profile");
  await page.getByRole("link", { name: /Your AI key/ }).click();
  await page.getByRole("textbox", { name: "API key" }).or(page.getByLabel("API key")).fill("sk-ant-e2e-own-key-4321");
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(page.getByText("…4321")).toBeVisible();
  await expect(page.getByText("1stPlate's defaults")).toBeVisible();

  await page.goto("/coach");
  await expect(page.getByText("sent to Anthropic")).toBeVisible();
  await page.getByRole("button", { name: "Turn on the coach" }).click();
  await expect(page.getByRole("link", { name: "On your own AI key" })).toBeVisible();

  await page.getByRole("link", { name: "On your own AI key" }).click();
  await page.getByRole("button", { name: "Remove key" }).click();
  await page.getByRole("button", { name: "Tap again to remove" }).click();
  await expect(page.getByRole("button", { name: "Save key" })).toBeVisible();
});
