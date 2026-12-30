import assert from "node:assert/strict";
import { before, test } from "node:test";
import { type Client, mcpClient, signUp } from "./client.ts";

let me: Client;
before(async () => {
  me = await signUp();
});

test("food log: quick add, change, list, delete", async () => {
  const meals = await me.call("GET", "/meals");
  assert.equal(meals.status, 200);
  assert.ok(meals.body.length > 0, "new accounts have meals");
  const day = "2026-12-01";

  const added = await me.call("POST", "/food-log", { mealId: meals.body[0].id, day, name: "Oats", energyKcal: 300 });
  assert.equal(added.status, 201, JSON.stringify(added.body));
  const id = added.body.id;

  assert.equal((await me.call("PATCH", `/food-log/${id}`, { energyKcal: 350 })).status, 200);
  const list = await me.call("GET", `/food-log?from=${day}&to=${day}`);
  assert.equal(list.status, 200);
  const entries = Array.isArray(list.body) ? list.body : list.body.entries;
  assert.equal(entries.length, 1);
  assert.equal(entries[0].energyKcal, 350);

  assert.equal((await me.call("DELETE", `/food-log/${id}`)).status, 204);
  const after = await me.call("GET", `/food-log?from=${day}&to=${day}`);
  assert.equal((Array.isArray(after.body) ? after.body : after.body.entries).length, 0);
});

test("food search finds built-in foods", async () => {
  const res = await me.call("GET", "/foods?q=banana");
  assert.equal(res.status, 200);
  assert.ok((Array.isArray(res.body) ? res.body : res.body.foods).length > 0);
});

test("targets: set as a calorie split and read back; shares must add up", async () => {
  const split = { mode: "split", energyKcal: 2200, proteinShare: 0.3, carbsShare: 0.4, fatShare: 0.3, waterL: 2.5 };
  assert.equal((await me.call("PUT", "/nutrition/target", { ...split, fatShare: 0.5 })).status, 400);
  const set = await me.call("PUT", "/nutrition/target", split);
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.equal((await me.call("GET", "/nutrition/target")).body.energyKcal, 2200);
});

test("measurements: log, list newest first, delete", async () => {
  const a = await me.call("POST", "/measurements", { metric: "body_mass", value: 80, recordedAt: "2026-12-01T08:00:00Z" });
  const b = await me.call("POST", "/measurements", { metric: "body_mass", value: 79.5, recordedAt: "2026-12-02T08:00:00Z" });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  assert.equal(b.status, 201);
  const list = await me.call("GET", "/measurements?metric=body_mass");
  assert.deepEqual(
    list.body.map((m: { value: number }) => m.value),
    [79.5, 80],
  );
  assert.equal((await me.call("DELETE", `/measurements/${a.body.id}`)).status, 204);
  assert.equal((await me.call("GET", "/measurements?metric=body_mass")).body.length, 1);
  assert.equal((await me.call("POST", "/measurements", { metric: "body_mass", value: "heavy" })).status, 400);
});

test("expenditure: a new account is told what it still needs", async () => {
  const res = await me.call("GET", "/nutrition/expenditure");
  assert.equal(res.status, 200);
  assert.equal(res.body.expenditure.kcal, null);
  assert.equal(res.body.expenditure.moreFoodDays, 10);
  assert.ok(res.body.trend === null || typeof res.body.trend.kg === "number");
});

test("medications: kept apart from supplements by kind, logged the same way", async () => {
  const med = await me.call("POST", "/supplements", { kind: "medication", name: "Ibuprofen", dose: 200, unit: "mg" });
  assert.equal(med.status, 201, JSON.stringify(med.body));
  assert.equal(med.body.kind, "medication");
  const sup = await me.call("POST", "/supplements", { name: "Creatine", dose: 5, unit: "g" });
  assert.equal(sup.body.kind, "supplement");

  const meds = await me.call("GET", "/supplements?kind=medication");
  assert.deepEqual(meds.body.map((s: { name: string }) => s.name), ["Ibuprofen"]);
  assert.equal((await me.call("GET", "/supplements")).body.length, 2);

  // A replace without kind keeps it.
  const put = await me.call("PUT", `/supplements/${med.body.id}`, { name: "Ibuprofen", dose: 400, unit: "mg" });
  assert.equal(put.body.kind, "medication");

  const taken = await me.call("POST", "/supplements/intakes", { supplementId: med.body.id });
  assert.equal(taken.status, 201);
  assert.equal(taken.body.kind, "medication");
  assert.equal(taken.body.dose, 400);
});

test("food with no known weight: one serving, logged by servings only", async () => {
  const created = await me.call("POST", "/foods", {
    name: "Zero Energy Drink",
    energyKcal: 10,
    proteinKg: 0,
    carbsKg: 0.006,
    fatKg: 0,
    servings: [{ name: "1 can", massKg: 0.473 }],
    massUnknown: true,
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.massUnknown, true);
  // The one serving stands in as 100 g, so the per-100 g values are per can.
  assert.deepEqual(created.body.servings.map((s: { name: string; massKg: number }) => [s.name, s.massKg]), [["1 can", 0.1]]);

  const meals = await me.call("GET", "/meals");
  const base = { mealId: meals.body[0].id, day: "2026-12-02", foodId: created.body.id };
  assert.equal((await me.call("POST", "/food-log", { ...base, massKg: 0.2 })).body.error, "mass_unknown");
  const logged = await me.call("POST", "/food-log", { ...base, servingId: created.body.servings[0].id, quantity: 2 });
  assert.equal(logged.status, 201, JSON.stringify(logged.body));
  assert.equal(logged.body.energyKcal, 20);
  assert.equal((await me.call("PATCH", `/food-log/${logged.body.id}`, { massKg: 0.1 })).body.error, "mass_unknown");
  assert.equal((await me.call("POST", `/foods/${created.body.id}/servings`, { name: "half", massKg: 0.05 })).status, 409);

  const two = await me.call("POST", "/foods", { name: "Two", energyKcal: 1, proteinKg: 0, carbsKg: 0, fatKg: 0, servings: [{ name: "a", massKg: 0.1 }, { name: "b", massKg: 0.2 }], massUnknown: true });
  assert.equal(two.body.error, "one_serving");
});

test("recipes: steps are kept until they are replaced, and it logs by its serving", async () => {
  const me = await signUp();
  const oats = (await me.call("POST", "/foods", { name: "My oats", energyKcal: 380, proteinKg: 0.013, carbsKg: 0.06, fatKg: 0.007 })).body;
  await me.call("POST", "/foods", { name: "An apple bar", energyKcal: 400, proteinKg: 0, carbsKg: 0.1, fatKg: 0 });
  const body = { name: "Porridge", servings: 2, ingredients: [{ foodId: oats.id, massKg: 0.1 }] };
  const made = await me.call("POST", "/recipes", { ...body, steps: ["Boil the milk", " Stir in the oats "] });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.deepEqual(made.body.steps, ["Boil the milk", "Stir in the oats"]);
  const path = `/recipes/${made.body.id}`;
  // Your own foods, without recipes or built-in ones.
  const mine = async (q = "") => (await me.call("GET", `/foods?mine=true${q}`)).body.map((f: { name: string }) => f.name);
  assert.deepEqual(await mine(), ["An apple bar", "My oats"]);
  assert.deepEqual(await mine("&q=oats"), ["My oats"]);
  // An app that doesn't know about steps leaves them alone.
  assert.deepEqual((await me.call("PUT", path, { ...body, name: "Oats" })).body.steps, ["Boil the milk", "Stir in the oats"]);
  assert.deepEqual((await me.call("PUT", path, { ...body, steps: [] })).body.steps, []);
  assert.equal((await me.call("PUT", path, { ...body, steps: [" "] })).status, 400);

  // So does one that doesn't know about its source; null clears it.
  assert.equal((await me.call("PUT", path, { ...body, source: " Grandma " })).body.source, "Grandma");
  assert.equal((await me.call("PUT", path, body)).body.source, "Grandma");
  assert.equal((await me.call("PUT", path, { ...body, source: null })).body.source, null);
  // The same goes for how well it freezes, 1 to 5.
  assert.equal((await me.call("PUT", path, { ...body, freezerRating: 4 })).body.freezerRating, 4);
  assert.equal((await me.call("PUT", path, body)).body.freezerRating, 4);
  assert.equal((await me.call("GET", "/recipes")).body[0].freezerRating, 4);
  for (const freezerRating of [0, 6, 2.5]) assert.equal((await me.call("PUT", path, { ...body, freezerRating })).status, 400);
  assert.equal((await me.call("PUT", path, { ...body, freezerRating: null })).body.freezerRating, null);

  const { servingId } = (await me.call("GET", path)).body;
  const mealId = (await me.call("GET", "/meals")).body[0].id;
  const logged = await me.call("POST", "/food-log", { mealId, day: "2026-12-01", foodId: made.body.id, servingId, quantity: 2 });
  assert.equal(logged.status, 201, JSON.stringify(logged.body));
  assert.equal(Math.round(logged.body.energyKcal), 380);
});

test("recipes: listed by name until put in an order, with new ones last", async () => {
  const [me, other] = [await signUp(), await signUp()];
  const add = async (name: string) => {
    const foodId = (await me.call("POST", "/foods", { name: "Oats", energyKcal: 380, proteinKg: 0, carbsKg: 0, fatKg: 0 })).body.id;
    return (await me.call("POST", "/recipes", { name, servings: 1, ingredients: [{ foodId, massKg: 0.1 }] })).body.id as string;
  };
  const names = async () => (await me.call("GET", "/recipes")).body.map((r: { name: string }) => r.name);
  const [c, a, b] = [await add("C"), await add("A"), await add("B")];
  assert.deepEqual(await names(), ["A", "B", "C"]);
  assert.equal((await me.call("PUT", "/recipes/order", { ids: [c, a, b] })).status, 204);
  await add("AA");
  assert.deepEqual(await names(), ["C", "A", "B", "AA"]);
  // Changing a recipe keeps its place, and nobody else can move it.
  const { ingredients } = (await me.call("GET", `/recipes/${c}`)).body;
  await me.call("PUT", `/recipes/${c}`, { name: "Z", servings: 1, ingredients: [{ foodId: ingredients[0].food.id, massKg: 0.1 }] });
  await other.call("PUT", "/recipes/order", { ids: [b, a, c] });
  assert.deepEqual(await names(), ["Z", "A", "B", "AA"]);
});

test("MCP: an AI app sets a recipe's steps, source and freezer rating, and the order", async () => {
  const me = await signUp();
  const rpc = await mcpClient(me);
  const tool = async (name: string, args: object = {}) => {
    const result = await rpc("tools/call", { name, arguments: args });
    assert.ok(!result.isError, result.content[0].text);
    return result.content[0].text as string;
  };
  const foodId = (await me.call("POST", "/foods", { name: "Beans", energyKcal: 100, proteinKg: 0, carbsKg: 0, fatKg: 0 })).body.id;
  const body = { servings: 4, ingredients: [{ foodId, massKg: 0.4 }] };
  const bread = JSON.parse(await tool("create_recipe", { name: "Bread", ...body }));
  const chili = JSON.parse(await tool("create_recipe", { name: "Chili", ...body, steps: ["Simmer"], source: "Grandma", freezerRating: 5 }));
  assert.deepEqual([chili.steps, chili.source, chili.freezerRating], [["Simmer"], "Grandma", 5]);

  await tool("update_recipe", { id: chili.id, recipe: { name: "Chili", ...body, steps: ["Chop", "Simmer"], source: "https://example.com/chili", freezerRating: 4 } });
  const saved = (await me.call("GET", `/recipes/${chili.id}`)).body;
  assert.deepEqual([saved.steps, saved.source, saved.freezerRating], [["Chop", "Simmer"], "https://example.com/chili", 4]);

  await tool("order_recipes", { ids: [chili.id, bread.id] });
  assert.deepEqual(JSON.parse(await tool("list_recipes")).map((r: { name: string }) => r.name), ["Chili", "Bread"]);
});
