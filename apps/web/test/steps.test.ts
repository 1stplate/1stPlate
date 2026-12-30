import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSteps, splitStep } from "../src/lib/steps.ts";

test("steps: one per line, without pasted numbers and bullets", () => {
  assert.deepEqual(parseSteps("1. Chop the onion\n\n 2) Fry it\r\n- Add 2 eggs\n10 minutes in the oven\n1.5 cups of stock"), [
    "Chop the onion",
    "Fry it",
    "Add 2 eggs",
    "10 minutes in the oven",
    "1.5 cups of stock",
  ]);
});

test("splits a step at Enter, and a pasted list into its lines", () => {
  assert.deepEqual(splitStep("Fry it "), ["Fry it "]);
  assert.deepEqual(splitStep("Fry it\n"), ["Fry it", ""]);
  assert.deepEqual(splitStep("Fry it\n then serve"), ["Fry it", "then serve"]);
  assert.deepEqual(splitStep("1. Chop\n\n2. Fry\n"), ["Chop", "Fry"]);
});
