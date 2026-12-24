import assert from "node:assert/strict";
import { before, test } from "node:test";
import { type Client, signUp } from "./client.ts";

let me: Client;
let other: Client;
const iso = (d: string, t: string) => `${d}T${t}:00Z`;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

before(async () => {
  [me, other] = await Promise.all([signUp(), signUp()]);
  await me.call("PATCH", "/profile", { timezone: "UTC", birthDate: "1990-01-01", sex: "male" });
});

test("log a night, read its score, replace it, delete it", async () => {
  const d = day(-1);
  const saved = await me.call("PUT", `/sleep/${d}`, { bedAt: iso(day(-2), "23:00"), wakeAt: iso(d, "07:00") });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.score, 100);
  assert.equal(saved.body.asleepS, 8 * 3600);

  const again = await me.call("PUT", `/sleep/${d}`, { bedAt: iso(d, "01:00"), wakeAt: iso(d, "07:00"), awakeS: 3600, quality: 2 });
  assert.equal(again.body.asleepS, 5 * 3600);
  assert.ok(again.body.score < 50);

  const list = await me.call("GET", `/sleep?from=${day(-7)}&to=${day(0)}`);
  assert.equal(list.body.length, 1);
  assert.equal((await other.call("GET", `/sleep?from=${day(-7)}&to=${day(0)}`)).body.length, 0);

  assert.equal((await me.call("DELETE", `/sleep/${d}`)).status, 204);
  assert.equal((await me.call("GET", `/sleep?from=${day(-7)}&to=${day(0)}`)).body.length, 0);
});

test("a regular bedtime counts once there are three earlier nights", async () => {
  for (const n of [-6, -5, -4]) {
    const r = await me.call("PUT", `/sleep/${day(n)}`, { bedAt: iso(day(n - 1), "22:30"), wakeAt: iso(day(n), "06:30") });
    assert.equal(r.body.bedtimeShiftMin, null);
  }
  const late = await me.call("PUT", `/sleep/${day(-3)}`, { bedAt: iso(day(-3), "00:30"), wakeAt: iso(day(-3), "08:30") });
  assert.equal(late.body.bedtimeShiftMin, 120);
});

test("nights that can't be right are refused", async () => {
  const d = day(-1);
  const put = async (body: unknown, on = d) => (await me.call("PUT", `/sleep/${on}`, body)).status;
  assert.equal(await put({ bedAt: iso(d, "07:00"), wakeAt: iso(d, "06:00") }), 400);
  assert.equal(await put({ bedAt: iso(d, "01:00"), wakeAt: iso(d, "06:00"), awakeS: 6 * 3600 }), 400);
  // Woke on another day.
  assert.equal(await put({ bedAt: iso(d, "01:00"), wakeAt: iso(d, "06:00") }, day(-2)), 400);
  // Not yet.
  assert.equal(await put({ bedAt: iso(day(1), "22:00"), wakeAt: iso(day(2), "06:00") }, day(2)), 400);
});

test("the latest of each measurement, with the one before", async () => {
  const log = (metric: string, value: number, recordedAt: string) => me.call("POST", "/measurements", { metric, value, recordedAt });
  await log("waist_circumference", 0.9, iso(day(-9), "08:00"));
  await log("waist_circumference", 0.88, iso(day(-1), "08:00"));
  await log("waist_circumference", 0.95, iso(day(-20), "08:00"));
  await log("vo2_max", 48, iso(day(-1), "08:00"));
  await log("water", 0.5, iso(day(-1), "08:00"));
  assert.equal((await log("vo2_max", 500, iso(day(-1), "08:00"))).status, 400);
  const { body } = await me.call("GET", "/measurements/latest");
  assert.deepEqual(body.map((m: { metric: string }) => m.metric).sort(), ["vo2_max", "waist_circumference"]);
  const waist = body.find((m: { metric: string }) => m.metric === "waist_circumference");
  assert.equal(waist.value, 0.88);
  assert.equal(waist.previous.value, 0.9);
  assert.deepEqual((await other.call("GET", "/measurements/latest")).body, []);
});

test("goals can be set on VO2 max", async () => {
  const goal = await me.call("POST", "/goals", { kind: "measurement", metric: "vo2_max", target: 52 });
  assert.equal(goal.status, 201);
});
