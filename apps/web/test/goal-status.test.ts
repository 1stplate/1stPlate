import assert from "node:assert/strict";
import { test } from "node:test";
import { goalStatus } from "../src/lib/goal-status.ts";

const base = { achieved: false, abandonedAt: null, targetDate: null, plan: null, projection: null };
const toward = (trendPerWeek: number | null, projectedAt: string | null = null) => ({ trend: "toward" as const, trendPerWeek, projectedAt });
const status = (g: Partial<Parameters<typeof goalStatus>[0]>) => goalStatus({ ...base, ...g }).status;

test("goal status: abandoned and achieved come first", () => {
  assert.equal(status({ abandonedAt: "2026-12-01T00:00:00Z", achieved: true }), "abandoned");
  assert.equal(status({ achieved: true }), "achieved");
  assert.equal(status({}), null, "nothing to tell yet");
});

test("goal status: moving away or stalled is at risk", () => {
  assert.equal(status({ projection: { trend: "away", trendPerWeek: 1, projectedAt: null } }), "at_risk");
  assert.equal(status({ projection: { trend: "flat", trendPerWeek: 0, projectedAt: null } }), "at_risk");
});

test("goal status: against a plan, behind by more than 15% is off track", () => {
  const plan = { perWeek: -1 };
  assert.equal(status({ plan, projection: toward(-0.9) }), "on_track");
  assert.equal(status({ plan, projection: toward(-0.8) }), "off_track");
  assert.deepEqual(goalStatus({ ...base, plan, projection: toward(-1.5) }), { status: "on_track", note: "ahead" });
  assert.equal(status({ plan, projection: toward(null) }), null, "no trend yet");
  assert.equal(status({ plan, projection: { trend: "flat", trendPerWeek: null, projectedAt: null } }), null, "a slow plan is not a lack of progress");
});

test("goal status: against a date, more than a week late is off track", () => {
  assert.equal(status({ targetDate: "2027-03-01", projection: toward(1, "2027-03-05T00:00:00Z") }), "on_track");
  assert.equal(status({ targetDate: "2027-03-01", projection: toward(1, "2027-03-20T00:00:00Z") }), "off_track");
  assert.equal(status({ projection: toward(1, "2027-03-20T00:00:00Z") }), "on_track", "no date: moving the right way");
});
