import assert from "node:assert/strict";
import { test } from "node:test";
import { type RecipeSort, sortRecipes } from "../src/lib/recipe-sort.ts";

test("recipes sort by name, or by most per serving, or by how well they freeze", () => {
  const recipe = (name: string, servingMassKg: number, proteinKg: number, carbsKg: number, fatKg: number, freezerRating: number | null) => ({
    name, servingMassKg, energyKcal: 100, proteinKg, carbsKg, fatKg, freezerRating,
  });
  const list = [recipe("Curry", 0.5, 0.01, 0.01, 0.002, null), recipe("bread", 0.1, 0.02, 0.04, 0.002, 5), recipe("Apple pie", 0.1, 0.002, 0.06, 0.03, 2)];
  const order = (by: RecipeSort) => sortRecipes(list, by).map((r) => r.name);
  assert.deepEqual(order("manual"), ["Curry", "bread", "Apple pie"]);
  assert.deepEqual(order("name"), ["Apple pie", "bread", "Curry"]);
  // Per serving, not per 100 g: a big serving of curry has the most protein.
  assert.deepEqual(order("protein"), ["Curry", "bread", "Apple pie"]);
  assert.deepEqual(order("carbs"), ["Apple pie", "Curry", "bread"]);
  assert.deepEqual(order("fat"), ["Apple pie", "Curry", "bread"]);
  assert.deepEqual(order("freezer"), ["bread", "Apple pie", "Curry"]);
});
