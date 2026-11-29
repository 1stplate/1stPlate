// End-to-end check of the host on this machine, without Electron: start it on
// a throwaway data folder, use the app over HTTP, restart, and confirm the
// data is still there. CI runs this on every platform the app ships for.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { startHost } from "../src/host.js";

const dataDir = mkdtempSync(path.join(tmpdir(), "1stplate-smoke-"));
const port = Number(process.env.PORT ?? 3299);
const start = () => startHost({ dataDir, port, fork: (script, options) => fork(script, [], options) });
const step = (message) => console.log(`ok  ${message}`);

let host = await start();
try {
  step(`first start in ${host.readyMs} ms (database ${host.dbReadyMs} ms)`);
  const origin = host.url;
  let cookie = "";
  const call = async (pathname, body) => {
    const response = await fetch(origin + pathname, {
      method: body ? "POST" : "GET",
      headers: { origin, cookie, ...(body && { "content-type": "application/json" }) },
      body: body && JSON.stringify(body),
    });
    const set = response.headers.getSetCookie().map((c) => c.split(";")[0]);
    if (set.length) cookie = set.join("; ");
    return response;
  };

  assert.equal((await call("/api/v1/health")).status, 200);
  step("health");

  const signUp = await call("/api/auth/sign-up/email", { name: "Smoke Test", email: "smoke@example.com", password: "correct-horse-9" });
  assert.equal(signUp.status, 200);
  assert.equal((await (await call("/api/v1/me")).json()).email, "smoke@example.com");
  step("sign-up and session");

  const exercises = await (await call("/api/v1/exercises")).json();
  assert.ok(exercises.length > 800, `expected the seeded exercise library, got ${exercises.length}`);
  step(`${exercises.length} seeded exercises`);

  // Template creation runs in a transaction; fire several at once.
  const created = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      call("/api/v1/templates", { name: `Template ${i}`, exercises: [{ exerciseId: exercises[0].id, sets: [{}] }] }),
    ),
  );
  assert.deepEqual(created.map((r) => r.status), Array(10).fill(201));
  step("10 concurrent transactional writes");

  const template = await created[0].json();
  const routine = await call("/api/v1/routines", {
    name: "Morning",
    items: [{ kind: "task", name: "Stretch" }, { kind: "template", templateId: template.id }],
  });
  assert.equal(routine.status, 201);
  assert.deepEqual((await routine.json()).items.map((i) => i.kind), ["task", "template"]);
  step("routine with a task and a template");

  // An AI coach connected with a personal access token, over MCP.
  const { token } = await (await call("/api/v1/connections/tokens", { name: "Smoke", expiresInDays: 1 })).json();
  const mcp = async (method, params) => {
    const response = await fetch(`${origin}/api/mcp`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    assert.equal(response.status, 200);
    const text = await response.text();
    return JSON.parse(text.match(/^data: (.*)$/m)?.[1] ?? text).result;
  };
  const { tools } = await mcp("tools/list");
  assert.ok(tools.some((t) => t.name === "create_template"));
  const listed = await mcp("tools/call", { name: "list_templates", arguments: {} });
  assert.equal(JSON.parse(listed.content[0].text).templates.length, 10);
  step(`MCP: ${tools.length} tools, reads data with a token`);

  // A webhook on this computer gets a signed event when an AI coach changes something.
  const received = [];
  const receiver = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      received.push({ body, signature: req.headers["1stplate-signature"] });
      res.end();
    });
  });
  await new Promise((r) => receiver.listen(0, "127.0.0.1", r));
  const hook = await (
    await call("/api/v1/webhooks", { url: `http://127.0.0.1:${receiver.address().port}/hook`, events: ["template.created"] })
  ).json();
  await mcp("tools/call", { name: "create_template", arguments: { name: "From the coach", exercises: [] } });
  for (let i = 0; i < 50 && received.length === 0; i++) await new Promise((r) => setTimeout(r, 100));
  receiver.close();
  assert.equal(received.length, 1);
  const [, t, v1] = received[0].signature.match(/^t=(\d+),v1=(\w+)$/);
  assert.equal(v1, createHmac("sha256", hook.secret).update(`${t}.${received[0].body}`).digest("hex"));
  assert.equal(JSON.parse(received[0].body).data.name, "From the coach");
  step("webhook delivered and signed");

  assert.equal((await call("/sign-in")).status, 200);
  step("page render");

  await host.stop();
  host = await start();
  step(`restart in ${host.readyMs} ms`);
  assert.equal((await (await call("/api/v1/me")).json()).email, "smoke@example.com");
  assert.equal((await (await call("/api/v1/templates")).json()).templates.length, 11);
  assert.equal((await (await call("/api/v1/routines")).json()).length, 1);
  step("session and data survived the restart");
} finally {
  await host.stop();
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
console.log("Smoke test passed.");
