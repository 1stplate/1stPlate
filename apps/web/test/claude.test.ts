import assert from "node:assert/strict";
import { test } from "node:test";
import { claudeConnectUrl } from "../src/lib/claude.ts";

test("claudeConnectUrl: fills in Claude's connector form", () => {
  assert.equal(
    claudeConnectUrl("https://app.1stplate.com/api/mcp"),
    "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=1stPlate&connectorUrl=https%3A%2F%2Fapp.1stplate.com%2Fapi%2Fmcp",
  );
});

test("claudeConnectUrl: none for a copy Claude can't reach", () => {
  for (const url of [null, "http://localhost:3210/api/mcp", "http://app.example.com/api/mcp", "https://192.168.1.5/api/mcp", "https://nas.local/api/mcp", "https://nas/api/mcp"])
    assert.equal(claudeConnectUrl(url), null, String(url));
});
