import assert from "node:assert/strict";
import { test } from "node:test";
import { origin, signUp } from "./client.ts";

async function withToken() {
  const me = await signUp();
  const made = await me.call("POST", "/connections/tokens", { name: "script", expiresInDays: null });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const send = (path: string, method = "GET", body?: object) =>
    fetch(`${origin}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${made.body.token}`,
        accept: "application/json, text/event-stream",
        ...(body && { "content-type": "application/json" }),
      },
      body: body && JSON.stringify(body),
    });
  return { me, tokenId: made.body.id as string, send };
}

test("tokens: a revoked token stops working at once", async () => {
  const { me, tokenId, send } = await withToken();
  const list = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} };
  assert.equal((await send("/api/v1/workouts")).status, 200);
  assert.notEqual((await send("/api/mcp", "POST", list)).status, 401);
  assert.equal((await me.call("DELETE", `/connections/tokens/${tokenId}`)).status, 200);
  assert.equal((await send("/api/v1/workouts")).status, 401);
  assert.equal((await send("/api/mcp", "POST", list)).status, 401);
});

test("tokens: can't add anything that would outlive them", async () => {
  const { me, send } = await withToken();
  const id = crypto.randomUUID();
  for (const [method, path, body] of [
    ["GET", "/webhooks"],
    ["POST", "/webhooks", { url: "https://example.com/hook", events: ["*"] }],
    ["PATCH", `/webhooks/${id}`, { enabled: true }],
    ["POST", `/webhooks/${id}/test`],
    ["PUT", "/ai-key", { provider: "anthropic", key: "sk-ant-not-a-real-key", model: "claude" }],
    ["DELETE", "/ai-key"],
    ["POST", "/ai-key/models", { provider: "anthropic", key: "sk-ant-not-a-real-key" }],
    ["POST", "/ai-key/openrouter", { code: "code", verifier: "v".repeat(43) }],
    ["POST", "/notifications/devices", { endpoint: "https://example.com/push", keys: { p256dh: "a", auth: "b" }, label: "x" }],
    ["POST", "/notifications/devices/replace", {}],
  ] as [string, string, object?][]) {
    const res = await send(`/api/v1${path}`, method, body);
    assert.deepEqual([path, res.status, await res.json()], [path, 403, { error: "session_required" }]);
  }
  // Signed in, it still works.
  assert.equal((await me.call("GET", "/webhooks")).status, 200);
  assert.equal((await me.call("GET", "/ai-key")).status, 200);
  assert.equal((await me.call("POST", "/webhooks", { url: "https://example.com/hook", events: ["*"] })).status, 201);
});
