import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";
import { type Client, origin, signUp } from "./client.ts";

/**
 * Label scans against a stand-in for the Anthropic API. The server under test
 * must run with ANTHROPIC_API_KEY set and ANTHROPIC_BASE_URL pointing here
 * (as CI does); without them these tests are skipped.
 */
const stubUrl = new URL(process.env.ANTHROPIC_BASE_URL ?? "http://127.0.0.1:4010");

/** What the stub answers next, and the last request it was sent. */
let reply: Record<string, unknown> = {};
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- request bodies are checked with asserts
let lastRequest: any;

/** The API key a request carried, in either header the SDK uses. */
const keyOf = (headers: Record<string, string | undefined>) => headers["x-api-key"] ?? headers.authorization?.replace(/^Bearer /, "");

let stub: Server;
let me: Client;
let available = false;

before(async () => {
  stub = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const json = (data: unknown) => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(data));
      };
      // Checking a key before it's saved.
      if (req.method === "GET") return json({ data: [], has_more: false, first_id: null, last_id: null });
      lastRequest = { ...JSON.parse(body), headers: req.headers };
      // A server that sends the caller somewhere else.
      if (req.url?.startsWith("/v1/redirect/")) {
        res.writeHead(307, { location: `${stubUrl.origin}/v1/openai/chat/completions` });
        return res.end();
      }
      // An OpenAI-compatible server, which may wrap the JSON in a code fence.
      if (req.url?.startsWith("/v1/openai/")) return json({ choices: [{ message: { content: `Here it is:\n\`\`\`json\n${JSON.stringify(reply)}\n\`\`\`` } }] });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          id: "msg_stub",
          type: "message",
          role: "assistant",
          model: lastRequest.model,
          content: [{ type: "text", text: JSON.stringify(reply) }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
      );
    });
  });
  await new Promise<void>((resolve) => stub.listen(Number(stubUrl.port), stubUrl.hostname, resolve));
  me = await signUp();
  available = (await me.call("GET", "/scan")).body.available;
});
after(() => stub.close());

/** A 1×1 PNG. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");
const photo = (bytes: Uint8Array<ArrayBuffer> = PNG) => {
  const form = new FormData();
  form.set("file", new Blob([bytes]), "label.png");
  return form;
};

const label = {
  isLabel: true,
  name: "Oat Cookies",
  brand: "Acme",
  barcode: "0 12345 67890 5",
  servingName: "2 cookies",
  servingGrams: 30,
  basis: "serving",
  energyKcal: 140,
  energyKj: null,
  proteinG: 2,
  carbsG: 20,
  fatG: 6,
  fiberG: 1,
  sugarG: 8,
  saturatedFatG: 3,
  sodiumMg: 95,
};

test("label scan: off until the person turns it on", async (t) => {
  if (!available) return t.skip("no vision model set up on the server");
  const status = await me.call("GET", "/scan");
  assert.equal(status.body.enabled, false);
  assert.equal((await me.call("POST", "/scan/label", photo())).body.error, "scans_off");
});

test("label scan: reads a label into a draft food", async (t) => {
  if (!available) return t.skip("no vision model set up on the server");
  assert.equal((await me.call("PATCH", "/profile", { aiPhotos: true })).status, 200);

  assert.equal((await me.call("POST", "/scan/label", photo(new TextEncoder().encode("not a photo")))).body.error, "not_an_image");

  reply = label;
  const read = await me.call("POST", "/scan/label", photo());
  assert.equal(read.status, 200, JSON.stringify(read.body));
  assert.equal(lastRequest.model, "claude-haiku-5-5");
  assert.equal(lastRequest.messages[0].content[0].type, "image");
  assert.equal(lastRequest.messages[0].content[0].source.media_type, "image/jpeg");
  assert.deepEqual(read.body.serving, { name: "2 cookies", massKg: 0.03 });
  assert.equal(read.body.barcode, "012345678905");
  assert.equal(read.body.perServing.energyKcal, 140);
  assert.equal(read.body.perServing.sodiumKg, 0.000095);

  reply = { ...label, isLabel: false };
  assert.equal((await me.call("POST", "/scan/label", photo())).body.error, "not_a_label");

  // Both reads count; the photo that wasn't one didn't reach the model.
  assert.equal((await me.call("GET", "/scan")).body.today.used, 2);
});

test("meal scan: lists foods with a weight and matches to pick from", async (t) => {
  if (!available) return t.skip("no vision model set up on the server");
  reply = {
    isFood: true,
    items: [
      { name: "Banana", search: "banana", grams: 118 },
      { name: "Qwzx", search: "qwzx", grams: 50 },
    ],
    label: null,
  };
  const read = await me.call("POST", "/scan/meal", photo());
  assert.equal(read.status, 200, JSON.stringify(read.body));
  const [banana, unknown] = read.body.items;
  assert.equal(banana.massKg, 0.12);
  assert.match(banana.matches[0].name, /banana/i);
  assert.ok(banana.matches.length <= 3);
  assert.deepEqual(unknown.matches, []);
  assert.equal(read.body.label, null);

  // A can held up to its label: the label comes back as a draft food.
  const { isLabel, ...printed } = label;
  assert.equal(isLabel, true);
  reply = { isFood: true, items: [{ name: "Monster Energy Zero Sugar", search: "monster zero sugar", grams: 473 }], label: { ...printed, servingName: "1 can", servingGrams: null, energyKcal: 10 } };
  const can = await me.call("POST", "/scan/meal", photo());
  assert.equal(can.status, 200, JSON.stringify(can.body));
  // The label gave no size, so the can's estimated mass stands in.
  assert.deepEqual(can.body.label.serving, { name: "1 can", massKg: 0.475 });
  assert.equal(can.body.label.perServing.energyKcal, 10);

  reply = { isFood: false, items: [], label: null };
  assert.equal((await me.call("POST", "/scan/meal", photo())).body.error, "no_food");
});

test("scans: on your own key, with no daily limit", async (t) => {
  if (!available) return t.skip("no vision model set up on the server");
  const own = await signUp();
  await own.call("PATCH", "/profile", { aiPhotos: true });
  const saved = await own.call("PUT", "/ai-key", { provider: "anthropic", key: "sk-ant-own-scan-key-1234" });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal((await own.call("GET", "/scan")).body.ownKey, true);

  reply = label;
  assert.equal((await own.call("POST", "/scan/label", photo())).status, 200);
  assert.equal(keyOf(lastRequest.headers), "sk-ant-own-scan-key-1234");
  assert.equal((await own.call("GET", "/scan")).body.today.used, 0, "own-key scans don't count");

  // An OpenAI-compatible server here is on a private address: refused on a shared server.
  const local = await own.call("PUT", "/ai-key", { provider: "openai", key: "sk-local", baseUrl: `${stubUrl.origin}/v1/openai`, model: "vision-model" });
  if (local.status === 400) return assert.equal(local.body.error, "invalid_url");
  assert.equal(local.status, 200, JSON.stringify(local.body));
  const read = await own.call("POST", "/scan/label", photo());
  assert.equal(read.status, 200, JSON.stringify(read.body));
  assert.equal(read.body.perServing.energyKcal, 140);
  assert.equal(lastRequest.model, "vision-model");
  assert.equal(lastRequest.headers.authorization, "Bearer sk-local");
  assert.match(lastRequest.messages[0].content[0].image_url.url, /^data:image\/jpeg;base64,/);

  // Redirects aren't followed: they could lead to a private address.
  const moved = await own.call("PUT", "/ai-key", { provider: "openai", key: "sk-local", baseUrl: `${stubUrl.origin}/v1/redirect`, model: "vision-model" });
  if (moved.status === 200) assert.notEqual((await own.call("POST", "/scan/label", photo())).status, 200);
});

test("MCP: photo tools read a photo sent as data, and refuse private links", async (t) => {
  if (!available) return t.skip("no vision model set up on the server");
  const coach = await signUp();
  const { token } = (await coach.call("POST", "/connections/tokens", { name: "mcp", expiresInDays: null })).body;
  const rpc = async (method: string, params: object) => {
    const res = await fetch(`${origin}/api/mcp`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, accept: "application/json, text/event-stream", "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const raw = await res.text();
    assert.equal(res.status, 200, raw.slice(0, 500));
    // The reply is JSON, or one server-sent event holding it.
    return JSON.parse(raw.startsWith("{") ? raw : raw.split("\n").find((l) => l.startsWith("data:"))!.slice(5)).result;
  };
  const scan = async (name: string, args: object) => {
    const result = await rpc("tools/call", { name, arguments: args });
    return { failed: Boolean(result.isError), text: result.content[0].text as string };
  };

  const names = (await rpc("tools/list", {})).tools.map((tool: { name: string }) => tool.name);
  assert.ok(names.includes("scan_meal_photo") && names.includes("scan_label_photo"));

  const base64 = PNG.toString("base64");
  // Off until the person turns it on, as in the app.
  assert.match((await scan("scan_meal_photo", { base64 })).text, /Photo scans are off/);
  await coach.call("PATCH", "/profile", { aiPhotos: true });

  reply = { isFood: true, items: [{ name: "Banana", search: "banana", grams: 118 }], label: null };
  const meal = await scan("scan_meal_photo", { base64: `data:image/png;base64,${base64}` });
  assert.equal(meal.failed, false, meal.text);
  assert.equal(JSON.parse(meal.text).items[0].massKg, 0.12);
  assert.match(JSON.parse(meal.text).items[0].matches[0].name, /banana/i);

  reply = label;
  const read = await scan("scan_label_photo", { base64 });
  assert.equal(JSON.parse(read.text).perServing.energyKcal, 140);
  assert.equal((await coach.call("GET", "/scan")).body.today.used, 2);

  // A photo over the MCP library's own 4 MB limit gets through to the image check.
  assert.match((await scan("scan_meal_photo", { base64: Buffer.alloc(12 * 1024 * 1024).toString("base64") })).text, /not_an_image/);
  assert.equal((await scan("scan_meal_photo", {})).failed, true);
  assert.equal((await scan("scan_meal_photo", { url: "https://169.254.169.254/latest" })).failed, true);
  assert.equal((await scan("scan_meal_photo", { url: "http://localhost:3000/icon.png" })).failed, true);
  assert.equal((await coach.call("GET", "/scan")).body.today.used, 2, "failed photos don't count");
});
