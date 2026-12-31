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

test("templates: a superset's intervals are checked, kept and carried into a workout", async () => {
  const supersets = [{ supersetGroup: 1, intervals: { work: 60, rest: 0, rounds: 5 } }];
  const pair = [1, 1].map((supersetGroup) => ({ exerciseId, supersetGroup, sets: [{ targetRepsMin: 10, targetRepsMax: 10 }] }));
  const made = await me.call("POST", "/templates", { name: "EMOM", exercises: pair, supersets });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.deepEqual(made.body.supersets, supersets);
  const path = `/templates/${made.body.id}`;

  const alone = await me.call("POST", "/templates", { name: "Bad", exercises: [pair[0]], supersets });
  assert.equal(alone.status, 400);
  assert.equal(alone.body.error, "unknown_superset");
  assert.equal((await me.call("POST", "/templates", { name: "Bad", exercises: pair, supersets: [...supersets, ...supersets] })).body.error, "duplicate_superset");
  assert.equal((await me.call("PUT", path, { name: "EMOM", exercises: [pair[0]], supersets })).status, 400);

  assert.deepEqual((await me.call("PUT", path, { name: "EMOM", exercises: pair })).body.supersets, supersets, "left out, they stay");
  const copied = await me.call("POST", `${path}/copy`);
  assert.deepEqual(copied.body.supersets, supersets);

  const started = await me.call("POST", "/workouts", { templateId: made.body.id });
  assert.equal(started.status, 201, JSON.stringify(started.body));
  assert.deepEqual(started.body.supersets, supersets);
  const split = await me.call("PUT", `/workouts/${started.body.id}`, { name: "EMOM", exercises: [pair[0]] });
  assert.deepEqual(split.body.supersets, [], "gone with its superset");
  await me.call("DELETE", `/workouts/${started.body.id}`);

  assert.deepEqual((await me.call("PUT", path, { name: "EMOM", exercises: pair, supersets: [] })).body.supersets, []);
  await me.call("DELETE", path);
  await me.call("DELETE", `/templates/${copied.body.id}`);
});

test("exercises: uppercut and the nordics track weight and reps", async () => {
  for (const name of ["Uppercut", "Nordic Curl", "Nordic Extension"]) {
    const found = (await me.call("GET", `/exercises?q=${encodeURIComponent(name)}`)).body;
    const list: { name: string; trackingType: string }[] = Array.isArray(found) ? found : found.exercises;
    assert.equal(list.find((e) => e.name === name)?.trackingType, "weight_reps", name);
  }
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

test("workouts: edit and delete many, or clear the history", async () => {
  const log = async (who: Client, startedAt: string) => {
    const w = await who.call("POST", "/workouts", { name: "Log", startedAt });
    assert.equal(w.status, 201, JSON.stringify(w.body));
    const at = new Date(Date.parse(startedAt) + 1_800_000).toISOString();
    await who.call("PUT", `/workouts/${w.body.id}`, { name: "Log", exercises: [{ exerciseId, sets: [{ weightKg: 50, reps: 5, completedAt: at }] }] });
    const end = await who.call("POST", `/workouts/${w.body.id}/finish`, { endedAt: new Date(Date.parse(startedAt) + 3_600_000).toISOString() });
    assert.equal(end.status, 200, JSON.stringify(end.body));
    return w.body.id as string;
  };
  await me.call("PATCH", "/profile", { timezone: "America/New_York" });
  // The US clocks went forward on 8 March 2026: 07:00 is 12:00 UTC before, 11:00 UTC after.
  const a = await log(me, "2026-03-07T12:00:00.000Z");
  const b = await log(me, "2026-03-01T12:00:00.000Z");
  const d = await log(me, "2026-02-01T12:00:00.000Z");
  const theirs = await log(other, "2026-03-07T12:00:00.000Z");
  const open = (await me.call("POST", "/workouts", { name: "Now" })).body.id;

  const edited = await me.call("POST", "/workouts/edit", { ids: [a, b, theirs, open], name: "Push", moveDays: 2 });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.deepEqual(edited.body, { updated: 2 }, "someone else's and the one in progress are skipped");
  const moved = (await me.call("GET", `/workouts/${a}`)).body;
  assert.equal(moved.name, "Push");
  assert.equal(moved.startedAt, "2026-03-09T11:00:00.000Z", "the local time stays");
  assert.equal(moved.endedAt, "2026-03-09T12:00:00.000Z");
  assert.equal(moved.exercises[0].sets[0].completedAt, "2026-03-09T11:30:00.000Z", "sets move too");
  assert.equal((await me.call("GET", `/workouts/${b}`)).body.startedAt, "2026-03-03T12:00:00.000Z");
  assert.equal((await other.call("GET", `/workouts/${theirs}`)).body.name, "Log");

  assert.equal((await me.call("POST", "/workouts/edit", { ids: [a], moveDays: 3650 })).status, 400, "not into the future");
  assert.equal((await me.call("GET", `/workouts/${a}`)).body.startedAt, "2026-03-09T11:00:00.000Z", "a refused move changes nothing");
  assert.equal((await me.call("POST", "/workouts/edit", { ids: [a] })).status, 400, "nothing to change");

  for (const bad of [{}, { ids: [] }, { all: false }, { ids: [a], all: true }]) {
    assert.equal((await me.call("POST", "/workouts/delete", bad)).status, 400, JSON.stringify(bad));
  }
  assert.deepEqual((await me.call("POST", "/workouts/delete", { ids: [a, theirs, open] })).body, { deleted: 1 });
  assert.equal((await me.call("GET", `/workouts/${a}`)).status, 404);
  assert.equal((await me.call("GET", `/workouts/${d}`)).status, 200);

  assert.deepEqual((await me.call("POST", "/workouts/delete", { all: true })).body, { deleted: 2 });
  assert.deepEqual((await me.call("GET", "/workouts")).body, []);
  assert.equal((await me.call("GET", "/workouts/current")).body.id, open, "the one in progress stays");
  assert.equal((await other.call("GET", `/workouts/${theirs}`)).status, 200);
  await me.call("DELETE", `/workouts/${open}`);
  await other.call("DELETE", `/workouts/${theirs}`);
  await me.call("PATCH", "/profile", { timezone: "UTC" });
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
