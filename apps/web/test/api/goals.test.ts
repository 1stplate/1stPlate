import assert from "node:assert/strict";
import { test } from "node:test";
import { signUp } from "./client.ts";

test("goals: an abandoned goal stays listed, can't be edited, and frees its metric", async () => {
  const me = await signUp();
  const first = await me.call("POST", "/goals", { kind: "measurement", metric: "waist_circumference", target: 0.8 });
  assert.equal(first.status, 201, JSON.stringify(first.body));

  const abandoned = await me.call("POST", `/goals/${first.body.id}/abandon`);
  assert.equal(abandoned.status, 200, JSON.stringify(abandoned.body));
  assert.equal(abandoned.body.status, "abandoned");
  assert.ok(abandoned.body.abandonedAt);
  assert.equal((await me.call("POST", `/goals/${first.body.id}/abandon`)).status, 404, "already abandoned");
  assert.equal((await me.call("PATCH", `/goals/${first.body.id}`, { target: 0.75 })).status, 404, "abandoned goals are read-only");

  const second = await me.call("POST", "/goals", { kind: "measurement", metric: "waist_circumference", target: 0.78 });
  assert.equal(second.status, 201, JSON.stringify(second.body));
  const list = (await me.call("GET", "/goals")).body as { id: string; status: string | null }[];
  assert.deepEqual(list.map((g) => g.id).sort(), [first.body.id, second.body.id].sort(), "the new goal doesn't replace the abandoned one");

  assert.equal((await (await signUp()).call("POST", `/goals/${second.body.id}/abandon`)).status, 404, "someone else's goal");
});

test("goals: a new goal isn't judged on what was logged before it", async () => {
  const me = await signUp();
  for (const days of [28, 21, 14, 7, 0]) {
    const recordedAt = new Date(Date.now() - days * 86_400_000 - 60_000).toISOString();
    const logged = await me.call("POST", "/measurements", { metric: "body_mass", value: 90 - days * 0.1, recordedAt });
    assert.equal(logged.status, 201, JSON.stringify(logged.body));
  }
  const goal = await me.call("POST", "/goals", { kind: "measurement", metric: "body_mass", target: 80, pace: 0.005 });
  assert.equal(goal.status, 201, JSON.stringify(goal.body));
  assert.equal(goal.body.start, 90);
  assert.equal(goal.body.status, null);
  assert.equal(goal.body.projection.trendPerWeek, null, "projected from the plan alone");
});
