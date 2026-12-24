import assert from "node:assert/strict";
import { test } from "node:test";
import { setsLabel } from "../src/lib/template-sets.ts";

const set = { setType: "working" as const, targetRepsMin: null, targetRepsMax: null, targetDurationS: null, targetDistanceM: null };

test("like sets in a row are counted together", () => {
  const range = { ...set, targetRepsMin: 8, targetRepsMax: 12 };
  const warmup = { ...set, setType: "warmup" as const, targetRepsMin: 10, targetRepsMax: 10 };
  assert.equal(setsLabel([warmup, range, range, range], "metric"), "Warm-up 1 × 10 reps, 3 × 8-12 reps");
});

test("one-sided, missing and timed targets", () => {
  assert.equal(setsLabel([{ ...set, targetRepsMax: 5 }], "metric"), "1 × 5 reps");
  assert.equal(setsLabel([set, set], "metric"), "2 sets");
  assert.equal(setsLabel([], "metric"), "No sets");
  assert.equal(setsLabel([{ ...set, targetDurationS: 60 }], "metric"), "1 × 1:00");
  assert.equal(setsLabel([{ ...set, targetDistanceM: 5000, targetDurationS: 1500 }], "metric"), "1 × 5 km in 25:00");
});
