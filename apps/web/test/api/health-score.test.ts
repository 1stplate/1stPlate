import assert from "node:assert/strict";
import { test } from "node:test";
import { signUp } from "./client.ts";

const at = (days: number, time = "08:00") => `${new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)}T${time}:00Z`;

test("health score grows from what is logged, and is private to each person", async () => {
  const [me, other] = await Promise.all([signUp(), signUp()]);
  await me.call("PATCH", "/profile", { timezone: "UTC", birthDate: "1986-01-01", sex: "male", heightM: 1.8 });
  const empty = await me.call("GET", "/health-score");
  assert.equal(empty.status, 200);
  assert.equal(empty.body.score, null);
  assert.deepEqual(empty.body.parts, []);
  assert.equal(empty.body.history.length, 12);

  const log = (metric: string, value: number, recordedAt: string) => me.call("POST", "/measurements", { metric, value, recordedAt });
  await log("waist_circumference", 0.86, at(2));
  await log("resting_heart_rate", 52, at(2));
  // Waist and resting heart rate are enough for an estimate.
  const estimated = (await me.call("GET", "/health-score")).body;
  assert.equal(estimated.details.cardio.estimated, true);
  assert.ok(estimated.fitnessAge < estimated.age);
  assert.equal(estimated.score, null);

  await log("vo2_max", 52, at(1));
  for (const d of [1, 2, 3]) {
    const night = await me.call("PUT", `/sleep/${at(d).slice(0, 10)}`, { bedAt: at(d + 1, "23:00"), wakeAt: at(d, "07:00") });
    assert.equal(night.status, 200);
  }
  const full = (await me.call("GET", "/health-score")).body;
  assert.deepEqual(full.parts.map((p: { part: string }) => p.part).sort(), ["body", "cardio", "sleep"]);
  assert.equal(full.details.cardio.estimated, false);
  assert.ok(full.score > 85 && full.score <= 100);
  assert.equal(full.history.at(-1).score, full.score);
  assert.equal(full.history[0].score, null);

  assert.equal((await other.call("GET", "/health-score")).body.score, null);
});
