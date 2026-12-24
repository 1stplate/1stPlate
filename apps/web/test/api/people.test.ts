import assert from "node:assert/strict";
import { before, test } from "node:test";
import { anonymous, type Client, origin, signUp } from "./client.ts";

let coach: Client;
let client: Client;
let stranger: Client;
let squat: string;
const off = { training: false, body: false, sleep: false, food: false, mood: false, photos: false };
const tokenOf = (url: string) => url.split("#")[1]!;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** Connects two people; `kind` is what `to` becomes to `from`. Returns the link's id. */
async function connect(from: Client, to: Client, kind: string, shares?: object) {
  const invite = await from.call("POST", "/people/invites", { kind, ...(kind === "coach" && shares && { shares }) });
  assert.equal(invite.status, 201);
  const accepted = await to.call("POST", "/people/invites/accept", { token: tokenOf(invite.body.url), ...(kind === "client" && shares && { shares }) });
  assert.equal(accepted.status, 201);
  return accepted.body.id as string;
}

async function train(who: Client, name: string) {
  const w = (await who.call("POST", "/workouts", { name })).body;
  const saved = await who.call("PUT", `/workouts/${w.id}`, {
    name,
    notes: "private note",
    startedAt: w.startedAt,
    exercises: [{ exerciseId: squat, notes: "knee hurts", sets: [{ reps: 5, weightKg: 100, completedAt: new Date().toISOString() }] }],
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal((await who.call("POST", `/workouts/${w.id}/finish`, {})).status, 200);
  return w.id as string;
}

before(async () => {
  [coach, client, stranger] = await Promise.all([signUp(), signUp(), signUp()]);
  await Promise.all([coach, client, stranger].map((c) => c.call("PATCH", "/profile", { timezone: "UTC" })));
  const library = (await coach.call("GET", "/exercises")).body as { id: string; sourceId: string | null }[];
  squat = library.find((e) => e.sourceId === "Barbell_Squat")!.id;
});

test("an invite shows who sent it, works once and can be cancelled", async () => {
  const invite = (await coach.call("POST", "/people/invites", { kind: "buddy" })).body;
  assert.match(invite.url, /\/invite#[\w-]{40,}$/);
  const token = tokenOf(invite.url);
  const look = await anonymous("POST", "/people/invites/look", { token });
  assert.deepEqual([look.status, look.body], [200, { kind: "buddy", name: "API Test" }]);
  // The link can't be read back.
  const listed = (await coach.call("GET", "/people")).body.invites.find((i: { id: string }) => i.id === invite.id);
  assert.deepEqual(Object.keys(listed).sort(), ["expiresAt", "id", "kind"]);

  assert.equal((await anonymous("POST", "/people/invites/accept", { token })).status, 401);
  assert.deepEqual((await coach.call("POST", "/people/invites/accept", { token })).body, { error: "own_invite" });
  const link = await client.call("POST", "/people/invites/accept", { token });
  assert.equal(link.status, 201);
  assert.equal((await stranger.call("POST", "/people/invites/accept", { token })).status, 404);
  assert.equal((await anonymous("POST", "/people/invites/look", { token })).status, 404);

  const again = (await client.call("POST", "/people/invites", { kind: "buddy" })).body;
  assert.equal((await coach.call("POST", "/people/invites/accept", { token: tokenOf(again.url) })).status, 409);
  assert.equal((await stranger.call("DELETE", `/people/invites/${again.id}`)).status, 404);
  assert.equal((await client.call("DELETE", `/people/invites/${again.id}`)).status, 204);
  assert.equal((await stranger.call("POST", "/people/invites/accept", { token: tokenOf(again.url) })).status, 404);
  assert.equal((await client.call("DELETE", `/people/${link.body.id}`)).status, 204);
});

test("buddies see each other's workouts and nothing else", async () => {
  const [a, b] = await Promise.all([signUp(), signUp()]);
  const workoutId = await train(b, "Leg day");
  const id = await connect(a, b, "buddy");
  const list = await a.call("GET", `/people/${id}/workouts`);
  assert.deepEqual(list.body.map((w: { name: string }) => w.name), ["Leg day"]);
  assert.deepEqual((await b.call("GET", `/people/${id}/workouts`)).body, []);

  const seen = await a.call("GET", `/people/${id}/workouts/${workoutId}`);
  assert.equal(seen.body.exercises[0].sets[0].weightKg, 100);
  assert.doesNotMatch(JSON.stringify(seen.body), /private note|knee hurts/);
  assert.equal(seen.body.burned.kcal, null);

  // One in progress isn't shown.
  const open = (await b.call("POST", "/workouts", { name: "Now" })).body;
  assert.equal((await a.call("GET", `/people/${id}/workouts/${open.id}`)).status, 404);

  for (const part of ["programs", "body", "sleep", "food", "mood", "photos"]) assert.equal((await a.call("GET", `/people/${id}/${part}`)).status, 404, part);
  // Holding the link's id is no use to anyone else.
  for (const path of ["", "/workouts", `/workouts/${workoutId}`]) assert.equal((await stranger.call("GET", `/people/${id}${path}`)).status, 404, path);
  assert.equal((await stranger.call("DELETE", `/people/${id}`)).status, 404);
  assert.equal((await a.call("PATCH", `/people/${id}`, { shares: off })).status, 404);

  assert.equal((await b.call("DELETE", `/people/${id}`)).status, 204);
  assert.equal((await a.call("GET", `/people/${id}/workouts`)).status, 404);
  assert.deepEqual((await a.call("GET", "/people")).body.people, []);
  // They can connect again.
  await connect(b, a, "buddy");
});

test("a coach sees only what the client shares, until it is turned off", async () => {
  const id = await connect(coach, client, "client");
  await client.call("POST", "/measurements", { metric: "body_mass", value: 80 });
  await client.call("PUT", `/mood/${day(0)}`, { score: 1, note: "secret feelings" });
  const workoutId = await train(client, "Squats");
  assert.equal((await coach.call("GET", "/people")).body.people[0].role, "client");
  assert.equal((await client.call("GET", "/people")).body.people[0].role, "coach");

  // Training only, to start with.
  const parts = ["body", "sleep", "food", "mood", "photos"];
  for (const part of parts) assert.equal((await coach.call("GET", `/people/${id}/${part}`)).status, 404, part);
  const seen = (await coach.call("GET", `/people/${id}/workouts/${workoutId}`)).body;
  assert.equal(seen.notes, "private note");
  // Calories come from weight, which isn't shared.
  assert.equal(seen.burned.kcal, null);

  // Only the client can change it, and they see nothing of the coach's.
  const all = Object.fromEntries(Object.keys(off).map((k) => [k, true]));
  assert.equal((await coach.call("PATCH", `/people/${id}`, { shares: all })).status, 404);
  for (const part of ["workouts", "programs", ...parts]) assert.equal((await client.call("GET", `/people/${id}/${part}`)).status, 404, part);
  assert.equal((await client.call("PATCH", `/people/${id}`, { shares: all })).status, 200);
  for (const part of parts) assert.equal((await coach.call("GET", `/people/${id}/${part}`)).status, 200, part);
  assert.equal((await coach.call("GET", `/people/${id}/body`)).body[0].value, 80);
  const mood = (await coach.call("GET", `/people/${id}/mood`)).body;
  assert.deepEqual(mood, [{ metric: "mood", score: 1, day: day(0) }]);

  await client.call("PATCH", `/people/${id}`, { shares: off });
  for (const part of ["workouts", `workouts/${workoutId}`, "programs", ...parts]) assert.equal((await coach.call("GET", `/people/${id}/${part}`)).status, 404, part);
  assert.equal((await coach.call("POST", `/people/${id}/templates`, { templateId: crypto.randomUUID() })).status, 404);
  assert.equal((await client.call("DELETE", `/people/${id}`)).status, 204);
});

test("a coach assigns a program and a workout, with their own exercises copied", async () => {
  const id = await connect(client, coach, "coach");
  const sled = (await coach.call("POST", "/exercises", { name: "Coach sled push", trackingType: "distance_duration" })).body.id;
  const template = (await coach.call("POST", "/templates", { name: "Sled day", exercises: [{ exerciseId: sled, sets: [{ setType: "working", targetDistanceM: 50 }] }] })).body;
  const program = (
    await coach.call("POST", "/programs", {
      name: "Base block",
      weeks: 2,
      sessions: [
        { week: 0, weekday: 0, name: "Squat", blocks: [{ exerciseId: squat, sets: 5, reps: 5, percent: 0.75 }] },
        { week: 1, weekday: 2, name: "Sled", templateId: template.id },
      ],
    })
  ).body;
  const given = await coach.call("POST", `/people/${id}/programs`, { programId: program.id, startDay: day(0) });
  assert.equal(given.status, 201, JSON.stringify(given.body));

  const theirs = (await client.call("GET", `/programs/${given.body.id}`)).body;
  assert.deepEqual([theirs.name, theirs.coach, theirs.sessions.length], ["Base block", "API Test", 2]);
  assert.notEqual(theirs.sessions[1].templateId, template.id);
  const copy = (await client.call("GET", `/templates/${theirs.sessions[1].templateId}`)).body;
  assert.equal(copy.exercises[0].exercise.name, "Coach sled push");
  assert.notEqual(copy.exercises[0].exerciseId, sled);
  // Assigning again reuses the copied exercise.
  assert.equal((await coach.call("POST", `/people/${id}/templates`, { templateId: template.id })).status, 201);
  const custom = (await client.call("GET", "/exercises")).body.filter((e: { name: string }) => e.name === "Coach sled push");
  assert.equal(custom.length, 1);

  // The coach can change it; the client's template stays the same one.
  const { sessions, name, weeks, startDay } = (await coach.call("GET", `/people/${id}/programs/${given.body.id}`)).body;
  const strip = (s: { blocks: object[] }) => ({ ...s, blocks: s.blocks.map((b) => ({ ...b, name: undefined, trackingType: undefined })) });
  const changed = await coach.call("PUT", `/people/${id}/programs/${given.body.id}`, { name: `${name} 2`, weeks, startDay, sessions: sessions.map(strip) });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  assert.equal(changed.body.sessions[1].templateId, theirs.sessions[1].templateId);

  // Not one the client made, and not someone else's client.
  const own = (await client.call("POST", "/programs", { name: "Mine", weeks: 1 })).body;
  assert.equal((await coach.call("PUT", `/people/${id}/programs/${own.id}`, { name: "Taken", weeks: 1 })).status, 404);
  assert.equal((await coach.call("DELETE", `/people/${id}/programs/${own.id}`)).status, 404);
  assert.equal((await stranger.call("POST", `/people/${id}/programs`, { programId: program.id })).status, 404);
  // A program of the client's can't be used as the coach's own.
  assert.equal((await coach.call("POST", `/people/${id}/programs`, { programId: own.id })).status, 404);

  // Ending it keeps the program and cuts the coach off.
  assert.equal((await coach.call("DELETE", `/people/${id}`)).status, 204);
  assert.equal((await coach.call("PUT", `/people/${id}/programs/${given.body.id}`, { name: "Late", weeks: 1 })).status, 404);
  assert.equal((await client.call("GET", `/programs/${given.body.id}`)).body.name, "Base block 2");
  // Nor does connecting again give the old program back.
  const next = await connect(client, coach, "coach");
  assert.equal((await coach.call("DELETE", `/people/${next}/programs/${given.body.id}`)).status, 404);
});

test("tokens can't read other people", async () => {
  const made = await coach.call("POST", "/connections/tokens", { name: "script", expiresInDays: null });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const res = await fetch(`${origin}/api/v1/people`, { headers: { authorization: `Bearer ${made.body.token}` } });
  assert.deepEqual([res.status, await res.json()], [403, { error: "session_required" }]);
});
