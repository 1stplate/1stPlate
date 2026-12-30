import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSteps } from "../src/lib/steps.ts";

test("steps: one per line, without pasted numbers and bullets", () => {
  assert.deepEqual(parseSteps("1. Chop the onion\n\n 2) Fry it\r\n- Add 2 eggs\n10 minutes in the oven\n1.5 cups of stock"), [
    "Chop the onion",
    "Fry it",
    "Add 2 eggs",
    "10 minutes in the oven",
    "1.5 cups of stock",
  ]);
});
