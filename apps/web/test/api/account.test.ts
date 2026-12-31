import assert from "node:assert/strict";
import { before, test } from "node:test";
import { anonymous, type Client, signUp } from "./client.ts";

let me: Client;
before(async () => {
  me = await signUp();
});

test("health needs no session", async () => {
  const res = await anonymous("GET", "/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "ok");
});

test("the API needs a session", async () => {
  assert.equal((await anonymous("GET", "/me")).status, 401);
  assert.equal((await anonymous("GET", "/workouts")).status, 401);
});

test("me is the signed-up account", async () => {
  const res = await me.call("GET", "/me");
  assert.equal(res.status, 200);
  assert.equal(res.body.email, me.email);
});

test("profile: food weights are set apart from the other units", async () => {
  assert.equal((await me.call("GET", "/profile")).body.foodUnit, "g");
  const imperial = await me.call("PATCH", "/profile", { unitSystem: "imperial" });
  assert.equal(imperial.body.foodUnit, "g");
  const oz = await me.call("PATCH", "/profile", { unitSystem: "metric", foodUnit: "oz" });
  assert.equal(oz.body.unitSystem, "metric");
  assert.equal(oz.body.foodUnit, "oz");
  assert.equal((await me.call("PATCH", "/profile", { foodUnit: "lb" })).status, 400);
});

test("profile: change and read back; bad values are refused", async () => {
  const set = await me.call("PATCH", "/profile", { unitSystem: "imperial", timezone: "America/Los_Angeles" });
  assert.equal(set.status, 200);
  const got = await me.call("GET", "/profile");
  assert.equal(got.body.unitSystem, "imperial");
  assert.equal(got.body.timezone, "America/Los_Angeles");
  assert.equal((await me.call("PATCH", "/profile", { timezone: "Mars/Olympus" })).status, 400);
  assert.equal((await me.call("PATCH", "/profile", { dashboardHidden: ["nope"] })).status, 400);
});
