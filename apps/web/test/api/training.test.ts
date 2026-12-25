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

test("templates: a sticky note belongs to the exercise", async () => {
  const made = await me.call("POST", "/templates", { name: "Cues", exercises: [{ exerciseId, stickyNote: "Elbows in", sets: [{}] }] });
  assert.equal(made.body.exercises[0].stickyNote, "Elbows in");
  assert.equal(made.body.exercises[0].notes, null);
  assert.equal((await me.call("GET", `/exercises/${exerciseId}`)).body.stickyNote, "Elbows in");
  assert.equal((await other.call("GET", `/exercises/${exerciseId}`)).body.stickyNote, null, "someone else doesn't see it");

  const kept = await me.call("PUT", `/templates/${made.body.id}`, { name: "Cues", exercises: [{ exerciseId, sets: [{}] }] });
  assert.equal(kept.body.exercises[0].stickyNote, "Elbows in", "left out, it stays");
  const cleared = await me.call("PUT", `/templates/${made.body.id}`, { name: "Cues", exercises: [{ exerciseId, stickyNote: null, sets: [{}] }] });
  assert.equal(cleared.body.exercises[0].stickyNote, null);
  await me.call("DELETE", `/templates/${made.body.id}`);
});

test("templates: intervals carry into a workout started from them", async () => {
  const intervals = { work: 60, rest: 30, rounds: 8 };
  const made = await me.call("POST", "/templates", { name: "Rope", exercises: [{ exerciseId, intervals, sets: [{}] }] });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.deepEqual(made.body.exercises[0].intervals, intervals);
  const bad = await me.call("POST", "/templates", { name: "Bad", exercises: [{ exerciseId, intervals: { work: 0, rest: 0, rounds: 1 } }] });
  assert.equal(bad.status, 400);

  const started = await me.call("POST", "/workouts", { templateId: made.body.id });
  assert.equal(started.status, 201, JSON.stringify(started.body));
  assert.deepEqual(started.body.exercises[0].intervals, intervals);
  await me.call("DELETE", `/workouts/${started.body.id}`);
  await me.call("DELETE", `/templates/${made.body.id}`);
});

test("exercises: clear history removes it from finished workouts", async () => {
  const found = (await me.call("GET", "/exercises?q=squat")).body;
  const squatId = (Array.isArray(found) ? found : found.exercises).find((x: { id: string }) => x.id !== exerciseId).id;
  const done = new Date().toISOString();
  const log = async (ids: string[]) => {
    const w = await me.call("POST", "/workouts", { name: "Log" });
    assert.equal(w.status, 201, JSON.stringify(w.body));
    const put = await me.call("PUT", `/workouts/${w.body.id}`, {
      name: "Log",
      exercises: ids.map((exerciseId) => ({ exerciseId, sets: [{ weightKg: 50, reps: 5, completedAt: done }] })),
    });
    assert.equal(put.status, 200, JSON.stringify(put.body));
    assert.equal((await me.call("POST", `/workouts/${w.body.id}/finish`, {})).status, 200);
    return w.body.id as string;
  };
  const alone = await log([exerciseId]);
  const mixed = await log([exerciseId, squatId]);

  const res = await me.call("DELETE", `/exercises/${exerciseId}/history`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body, { workouts: 2, emptied: 1 });
  assert.equal((await me.call("GET", `/exercises/${exerciseId}/history`)).body.sessions.length, 0);
  assert.equal((await me.call("GET", `/workouts/${alone}`)).status, 404, "a workout left empty is deleted");
  assert.equal((await me.call("GET", `/workouts/${mixed}`)).body.exercises.length, 1, "the other exercise stays");
  await me.call("DELETE", `/workouts/${mixed}`);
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

test("routines: many ticks at once all go through", async () => {
  const items = Array.from({ length: 100 }, () => ({ id: crypto.randomUUID(), kind: "water", amountL: 0.1 }));
  const made = await me.call("POST", "/routines", { name: "Water", items });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const today = new Date().toISOString().slice(0, 10);
  const ticks = Promise.all(items.map((i) => me.call("PUT", `/routines/${made.body.id}/days/${today}/items/${i.id}`, { checked: true })));
  const late = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("still waiting after 20 s")), 20_000).unref());
  assert.deepEqual([...new Set((await Promise.race([ticks, late])).map((r) => r.status))], [200]);
});

test("events: a day that doesn't exist is refused", async () => {
  assert.equal((await me.call("POST", "/events", { name: "Race", day: "2027-02-30" })).status, 400);
});

test("programs: a session whose template was deleted still starts", async () => {
  const runner = await signUp();
  const template = await runner.call("POST", "/templates", { name: "Gone", exercises: [{ exerciseId, sets: [{}] }] });
  const program = await runner.call("POST", "/programs", {
    name: "Block",
    startsOn: "2027-01-04",
    weeks: 1,
    sessions: [{ week: 0, weekday: 0, name: "Day one", templateId: template.body.id }],
  });
  assert.equal(program.status, 201, JSON.stringify(program.body));
  assert.ok((await runner.call("DELETE", `/templates/${template.body.id}`)).status < 300);
  const started = await runner.call("POST", "/workouts", { programSessionId: program.body.sessions[0].id });
  assert.equal(started.status, 201, JSON.stringify(started.body));
  assert.equal(started.body.name, "Day one");
});

test("workouts: a change made from an old copy is refused", async () => {
  const lifter = await signUp();
  const old = (await lifter.call("POST", "/workouts", { name: "Mine" })).body;
  const body = { name: "Mine", exercises: [{ exerciseId, sets: [{ reps: 5 }] }], updatedAt: old.updatedAt };
  const saved = await lifter.call("PUT", `/workouts/${old.id}`, body);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const stale = await lifter.call("PUT", `/workouts/${old.id}`, { ...body, exercises: [] });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error, "changed_since");
  assert.equal((await lifter.call("PUT", `/workouts/${old.id}`, { ...body, updatedAt: saved.body.updatedAt })).status, 200);
  assert.equal((await lifter.call("PUT", `/workouts/${old.id}`, { ...body, updatedAt: undefined })).status, 200, "without one it replaces");
});
