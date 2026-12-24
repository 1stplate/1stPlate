import assert from "node:assert/strict";
import { test } from "node:test";
import { activityScore, ageGap, bodyScore, healthHeadline, healthScore, mindScore } from "../src/lib/health.ts";

test("needs three parts, then weighs only the ones given", () => {
  assert.equal(healthScore({ cardio: 90, sleep: 90 }), null);
  assert.equal(healthScore({ cardio: 80, sleep: 80, body: 80 }), 80);
  // (100×25 + 50×20 + 0×15) / 60
  assert.equal(healthScore({ cardio: 100, sleep: 50, body: 0 }), 58);
});

test("150 minutes over three days is full marks for activity", () => {
  assert.equal(activityScore(150, 3), 100);
  assert.equal(activityScore(600, 7), 100);
  assert.equal(activityScore(0, 0), 0);
  assert.ok(activityScore(150, 1) < 100);
});

test("body uses waist first, then body fat, then BMI", () => {
  const all = { sex: "male", heightM: 1.8, waistM: 0.9, bodyFat: 0.38, weightKg: 130 } as const;
  assert.deepEqual(bodyScore(all), { by: "waist", value: 0.5, score: 100 });
  assert.equal(bodyScore({ ...all, waistM: null })?.score, 0);
  assert.equal(bodyScore({ ...all, waistM: null, bodyFat: null })?.by, "bmi");
  assert.equal(bodyScore({ ...all, waistM: null, bodyFat: null, weightKg: 72 })?.score, 100);
  assert.equal(bodyScore({ sex: null, heightM: null, waistM: 0.9, bodyFat: 0.2, weightKg: 80 }), null);
});

test("low stress and good mood score high, and either can be missing", () => {
  assert.equal(mindScore(1, -1), 100);
  assert.equal(mindScore(-2, 2), 0);
  assert.equal(mindScore(null, -2), 100);
  assert.equal(mindScore(null, null), null);
});

test("wording", () => {
  assert.equal(ageGap(30, 38), "8 years younger");
  assert.equal(ageGap(39, 38), "1 year older");
  assert.equal(ageGap(38, 38), "Same as your age");
  assert.equal(healthHeadline([{ part: "sleep", score: 90 }, { part: "activity", score: 40 }]), "Sleep is your strongest part. Activity has the most room.");
});
