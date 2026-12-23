import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { searchExercises } from "../src/lib/exercise-search.ts";

const seed = (file: string) =>
  JSON.parse(readFileSync(new URL(`../../../packages/db/seed/${file}`, import.meta.url), "utf8")) as { name: string }[];
const library = [...seed("exercises.json"), ...seed("activities.json")];
const top = (search: string, n = 3) => searchExercises(library, search).slice(0, n).map((e) => e.name);

test("exercise search: hyphens, spaces and plurals don't matter", () => {
  for (const search of ["pull-up", "pull up", "pullup", "pullups", "Pull Ups"]) assert.equal(top(search, 1)[0], "Pull-Up", search);
  assert.equal(top("push ups", 1)[0], "Push-Up");
});

test("exercise search: common lifts come first", () => {
  assert.ok(top("squat", 5).includes("Back Squat (Barbell)"), top("squat", 5).join(", "));
  assert.equal(top("back squat", 1)[0], "Back Squat (Barbell)");
  assert.ok(top("overhead tricep extension", 10).includes("Overhead Triceps Extension (Dumbbell)"));
  assert.equal(top("dead hang", 1)[0], "Dead Hang");
  assert.equal(top("mobility", 1)[0], "Mobility");
  assert.equal(top("overhead press", 1)[0], "Overhead Press (Barbell)");
  assert.deepEqual(top("overhead press dumbbell", 1), ["Overhead Press (Dumbbell)"]);
  assert.equal(top("dumbbell row", 1)[0], "Bent Over Row (Dumbbell)");
  assert.equal(top("wide grip pull up", 1)[0], "Wide-Grip Pull-Up");
});

test("exercise search: every word must match; empty keeps the order", () => {
  assert.deepEqual(searchExercises(library, "squat zzz"), []);
  assert.equal(searchExercises(library, "  ").length, library.length);
});
