import assert from "node:assert/strict";
import { test } from "node:test";
import { foodToKg, formatFood } from "../src/lib/units.ts";

test("food weights convert both ways in grams and ounces", () => {
  assert.equal(foodToKg(150, "g"), 0.15);
  assert.equal(formatFood(0.15, "g"), "150");
  assert.equal(formatFood(0.15, "oz"), "5.3");
  assert.equal(formatFood(foodToKg(4, "oz"), "oz", 2), "4");
});
