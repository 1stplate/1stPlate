import assert from "node:assert/strict";
import { before, test } from "node:test";
import { type Client, signUp } from "./client.ts";

let me: Client;
let other: Client;
let exerciseId: string;
before(async () => {
  [me, other] = await Promise.all([signUp(), signUp()]);
  const res = await me.call("GET", "/exercises?q=bench");
  assert.equal(res.status, 200);
  exerciseId = (Array.isArray(res.body) ? res.body : res.body.exercises)[0].id;
});

test("templates: create, read, replace, delete", async () => {
  const made = await me.call("POST", "/templates", {
    name: "Push",
    exercises: [{ exerciseId, sets: [{ targetRepsMin: 8, targetRepsMax: 12 }, { setType: "warmup" }] }],
  });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const id = made.body.id;

  const got = await me.call("GET", `/templates/${id}`);
  assert.equal(got.status, 200);
  assert.equal(got.body.exercises[0].sets.length, 2);
  assert.equal(got.body.exercises[0].sets[1].setType, "warmup");

  const replaced = await me.call("PUT", `/templates/${id}`, { name: "Push A", exercises: [{ exerciseId, sets: [{}] }] });
  assert.equal(replaced.status, 200);
  assert.equal((await me.call("GET", `/templates/${id}`)).body.exercises[0].sets.length, 1);

  assert.equal((await other.call("GET", `/templates/${id}`)).status, 404, "someone else's template is not found");
  assert.equal((await me.call("DELETE", `/templates/${id}`)).status, 204);
  assert.equal((await me.call("GET", `/templates/${id}`)).status, 404);
});

test("workouts: start, log sets, finish, list; one at a time", async () => {
  const started = await me.call("POST", "/workouts", { name: "Monday" });
  assert.equal(started.status, 201, JSON.stringify(started.body));
  const id = started.body.id;
  assert.equal((await me.call("POST", "/workouts", { name: "Second" })).status, 409, "only one in progress");
  assert.equal((await me.call("GET", "/workouts/current")).body?.id, id);

  const done = new Date().toISOString();
  const put = await me.call("PUT", `/workouts/${id}`, {
    name: "Monday",
    exercises: [{ exerciseId, sets: [{ weightKg: 60, reps: 8, completedAt: done }, { weightKg: 60, reps: 8 }] }],
  });
  assert.equal(put.status, 200, JSON.stringify(put.body));

  const finished = await me.call("POST", `/workouts/${id}/finish`, {});
  assert.equal(finished.status, 200, JSON.stringify(finished.body));
  assert.equal((await me.call("GET", "/workouts/current")).body, null);

  const list = await me.call("GET", "/workouts?limit=5");
  assert.equal(list.status, 200);
  assert.equal(list.body[0].id, id);
  assert.equal(list.body[0].setCount, 1, "only completed sets count");

  assert.equal((await other.call("GET", `/workouts/${id}`)).status, 404);
  assert.equal((await me.call("DELETE", `/workouts/${id}`)).status, 204);
  assert.equal((await me.call("GET", "/workouts?limit=5")).body.length, 0);
});

test("routines: schedule and tick off an item", async () => {
  const made = await me.call("POST", "/routines", {
    name: "Morning",
    items: [{ kind: "task", name: "Stretch" }],
    schedule: { days: [0, 1, 2, 3, 4, 5, 6], time: "07:00" },
  });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const today = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

  const schedule = await me.call("GET", `/routines/schedule?from=${from}&to=${to}`);
  assert.equal(schedule.status, 200);
  assert.ok(schedule.body.length >= 3, "every day in range");

  const routine = await me.call("GET", `/routines/${made.body.id}`);
  const item = routine.body.items[0];
  const tick = await me.call("PUT", `/routines/${made.body.id}/days/${today}/items/${item.id}`, { checked: true });
  assert.ok(tick.status === 200 || tick.status === 204, JSON.stringify(tick.body));

  const far = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
  assert.equal((await me.call("GET", `/routines/schedule?from=${today}&to=${far}`)).status, 400, "range is capped");
});
