import assert from "node:assert/strict";
import { test } from "node:test";
import { projectGoal, trendSince } from "../src/lib/projection.ts";

const DAY = 86_400_000;
const now = new Date("2027-01-02T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * DAY);

test("trend window: starts the day before the goal was set, at most 90 days back", () => {
  assert.deepEqual(trendSince(now, now), ago(1));
  assert.deepEqual(trendSince(ago(30), now), ago(31));
  assert.deepEqual(trendSince(ago(200), now), ago(90));
});

test("trend window: a gain before the goal was set doesn't count against it", () => {
  // Gaining until the goal was set 10 days ago, losing since.
  const points = Array.from({ length: 60 }, (_, i) => 59 - i).map((d) => ({ at: ago(d), value: d > 10 ? 90 - d * 0.1 : 88 + d * 0.1 }));
  const since = (startedAt: Date) => points.filter((p) => p.at >= trendSince(startedAt, now));
  assert.equal(projectGoal(since(now), 80, "down", { now }), null, "just set: no trend yet");
  assert.equal(projectGoal(since(ago(10)), 80, "down", { now })?.trend, "toward");
});
