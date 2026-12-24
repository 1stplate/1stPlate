import assert from "node:assert/strict";
import { test } from "node:test";
import { activityIndex, fitnessAge, vo2Estimate, vo2FromRun, vo2Percentile } from "../src/lib/cardio.ts";

test("table values come back as their own percentile", () => {
  assert.equal(vo2Percentile(48, "male", 25), 50);
  assert.equal(vo2Percentile(36.1, "female", 35), 75);
  assert.equal(vo2Percentile(16.3, "male", 75), 5);
});

test("percentile stays within 1 to 99 and falls with age", () => {
  assert.equal(vo2Percentile(90, "male", 40), 99);
  assert.equal(vo2Percentile(5, "male", 40), 1 + 0);
  assert.ok(vo2Percentile(40, "male", 60) > vo2Percentile(40, "male", 30));
});

test("a median VO2 max gives back its own age", () => {
  assert.equal(fitnessAge(48, "male"), 25);
  assert.equal(fitnessAge(37.8, "male"), 45);
  assert.equal(fitnessAge(40.1, "male"), 40);
  assert.equal(fitnessAge(18.3, "female"), 75);
});

test("fitness age stops at 20 and 80", () => {
  assert.equal(fitnessAge(70, "male"), 20);
  assert.equal(fitnessAge(12, "female"), 80);
});

test("run estimate matches Daniels' published VDOT values", () => {
  // 5K in 19:57 is VDOT 50; a 3:10:49 marathon is VDOT 50.
  assert.ok(Math.abs(vo2FromRun(5000, 19 * 60 + 57)! - 50) < 0.2);
  assert.ok(Math.abs(vo2FromRun(42195, 3 * 3600 + 10 * 60 + 49)! - 50) < 0.2);
  assert.equal(vo2FromRun(400, 60), null);
});

test("estimate without a test: fitter habits score higher", () => {
  const base = { sex: "male" as const, age: 40, waistM: 0.9, restingHr: 60 };
  assert.equal(vo2Estimate({ ...base, activity: 0 }), 45.9);
  assert.ok(vo2Estimate({ ...base, activity: activityIndex(4, 60) }) > vo2Estimate({ ...base, activity: 0 }));
  assert.equal(activityIndex(0.5, 60), 0);
  assert.equal(activityIndex(3, 45), 3.75);
});
