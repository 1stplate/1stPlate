import assert from "node:assert/strict";
import { before, test } from "node:test";
import { type Client, signUp } from "./client.ts";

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
