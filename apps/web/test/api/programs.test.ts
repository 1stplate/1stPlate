import assert from "node:assert/strict";
import { before, test } from "node:test";
import { type Client, signUp } from "./client.ts";

let me: Client;
let other: Client;
let squat: string;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const monday = (d: string) => new Date(Date.parse(d) - ((new Date(d).getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);

before(async () => {
  [me, other] = await Promise.all([signUp(), signUp()]);
  await Promise.all([me.call("PATCH", "/profile", { timezone: "UTC", unitSystem: "metric" }), other.call("PATCH", "/profile", { timezone: "UTC" })]);
  const library = (await me.call("GET", "/exercises")).body as { id: string; sourceId: string | null }[];
  squat = library.find((e) => e.sourceId === "Barbell_Squat")!.id;
});

const block = (over = {}) => ({ exerciseId: squat, sets: 3, reps: 5, percent: 0.8, ...over });

test("a starter fits the event and ends on it", async () => {
  const event = (await me.call("POST", "/events", { name: "City 5K", day: day(75) })).body;
  const made = await me.call("POST", "/programs/starters/5k", { eventId: event.id });
  assert.equal(made.status, 201);
  assert.equal(made.body.name, "City 5K");
  assert.equal(made.body.event.id, event.id);
  const schedule = await me.call("GET", `/programs/schedule?from=${day(0)}&to=${day(90)}`);
  const last = schedule.body.at(-1);
  assert.equal(last.day, event.day);
  assert.equal(last.name, "5K race day");
  assert.equal(last.blocks[0].distanceM, 5000);
  assert.equal(last.blocks[0].name, "Outdoor Run");

  const soon = (await me.call("POST", "/events", { name: "Marathon", day: day(20) })).body;
  const refused = await me.call("POST", "/programs/starters/marathon", { eventId: soon.id });
  assert.deepEqual([refused.status, refused.body.error], [400, "too_soon"]);

  // Deleting the event keeps the program.
  assert.equal((await me.call("DELETE", `/events/${event.id}`)).status, 204);
  assert.equal((await me.call("GET", `/programs/${made.body.id}`)).body.event, null);
  await me.call("DELETE", `/programs/${made.body.id}`);
});

test("every starter can be made without an event", async () => {
  for (const s of (await me.call("GET", "/programs/starters")).body) {
    const made = await me.call("POST", `/programs/starters/${s.id}`, {});
    assert.equal(made.status, 201, s.id);
    assert.ok(made.body.sessions.length > 20);
    assert.ok(made.body.sessions.every((x: { blocks: { name: string }[] }) => x.blocks.length > 0 && x.blocks.every((b) => b.name)));
    await me.call("DELETE", `/programs/${made.body.id}`);
  }
});

test("percentages become weights, and finishing the workout marks the session done", async () => {
  // A 100 kg single makes the estimated max 100.
  const past = (await me.call("POST", "/workouts", { startedAt: `${day(-3)}T10:00:00Z` })).body;
  await me.call("PUT", `/workouts/${past.id}`, {
    name: "Test",
    exercises: [{ exerciseId: squat, sets: [{ weightKg: 100, reps: 1, completedAt: `${day(-3)}T10:10:00Z` }] }],
  });
  await me.call("POST", `/workouts/${past.id}/finish`, { endedAt: `${day(-3)}T10:30:00Z` });

  const made = await me.call("POST", "/programs", {
    name: "Block",
    weeks: 1,
    startDay: day(0),
    phases: [{ name: "Volume", weeks: 1 }],
    sessions: [
      { week: 0, weekday: 0, name: "Squat", notes: "Go deep", blocks: [block({ percent: 0.81 })] },
      { week: 0, weekday: 2, name: "Rest" },
    ],
  });
  assert.equal(made.status, 201);
  assert.equal(made.body.startDay, monday(day(0)));
  const [session, rest] = made.body.sessions;

  const started = await me.call("POST", "/workouts", { programSessionId: session.id });
  assert.equal(started.status, 201);
  assert.equal(started.body.name, "Squat");
  assert.equal(started.body.notes, "Go deep");
  assert.deepEqual(
    started.body.exercises[0].sets.map((s: { weightKg: number; reps: number }) => [s.weightKg, s.reps]),
    [[80, 5], [80, 5], [80, 5]],
  );
  const { exercises } = started.body;
  exercises[0].sets[0].completedAt = new Date().toISOString();
  await me.call("PUT", `/workouts/${started.body.id}`, { name: "Squat", exercises });
  await me.call("POST", `/workouts/${started.body.id}/finish`, {});
  let now = (await me.call("GET", `/programs/${made.body.id}`)).body;
  assert.deepEqual(now.sessions.map((s: { done: boolean }) => s.done), [true, false]);

  now = (await me.call("PUT", `/programs/${made.body.id}/sessions/${rest.id}/done`, { done: true })).body;
  assert.equal(now.sessions[1].done, true);
  // Saving with ids keeps the marks; a session left out goes.
  const saved = await me.call("PUT", `/programs/${made.body.id}`, {
    name: "Block",
    weeks: 1,
    startDay: now.startDay,
    sessions: [{ id: session.id, week: 0, weekday: 1, name: "Squat", blocks: [block()] }],
  });
  assert.equal(saved.body.sessions.length, 1);
  assert.equal(saved.body.sessions[0].done, true);
  assert.equal((await me.call("GET", "/programs")).body[0].done, 1);
});

test("bad programs are refused, and nobody else's can be reached", async () => {
  const post = async (over: object, who = me) => (await who.call("POST", "/programs", { name: "X", weeks: 2, ...over })).status;
  assert.equal(await post({ sessions: [{ week: 2, weekday: 0, name: "Late" }] }), 400);
  assert.equal(await post({ phases: [{ name: "Base", weeks: 3 }] }), 400);
  assert.equal(await post({ sessions: [{ week: 0, weekday: 0, name: "?", blocks: [block({ exerciseId: crypto.randomUUID() })] }] }), 400);
  const template = (await me.call("POST", "/templates", { name: "Mine" })).body;
  assert.equal(await post({ sessions: [{ week: 0, weekday: 0, name: "T", templateId: template.id }] }), 201);
  assert.equal(await post({ sessions: [{ week: 0, weekday: 0, name: "T", templateId: template.id }] }, other), 400);

  const mine = (await me.call("POST", "/programs", { name: "Mine", weeks: 1, startDay: day(0), sessions: [{ week: 0, weekday: 0, name: "A" }] })).body;
  const event = (await me.call("POST", "/events", { name: "Meet", day: day(60) })).body;
  assert.equal((await other.call("GET", `/programs/${mine.id}`)).status, 404);
  assert.equal((await other.call("PATCH", `/programs/${mine.id}`, { name: "Taken" })).status, 404);
  assert.equal((await other.call("DELETE", `/programs/${mine.id}`)).status, 404);
  assert.equal((await other.call("PUT", `/programs/${mine.id}/sessions/${mine.sessions[0].id}/done`, { done: true })).status, 404);
  assert.equal((await other.call("POST", "/workouts", { programSessionId: mine.sessions[0].id })).status, 404);
  assert.equal(await post({ eventId: event.id }, other), 400);
  // Another program can't take over a session by its id.
  assert.equal(await post({ sessions: [{ id: mine.sessions[0].id, week: 0, weekday: 0, name: "Stolen" }] }, other), 409);
  assert.deepEqual((await other.call("GET", `/programs/schedule?from=${day(-7)}&to=${day(30)}`)).body, []);
});
