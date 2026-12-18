import assert from "node:assert/strict";
import { test } from "node:test";
import { type LabelRead, labelDraft } from "../src/lib/label.ts";

const blank: LabelRead = {
  isLabel: true,
  name: null,
  brand: null,
  barcode: null,
  servingName: null,
  servingGrams: null,
  basis: "serving",
  energyKcal: null,
  energyKj: null,
  proteinG: null,
  carbsG: null,
  fatG: null,
  fiberG: null,
  sugarG: null,
  saturatedFatG: null,
  sodiumMg: null,
};

test("per-serving label keeps its numbers, in kg", () => {
  const d = labelDraft({ ...blank, servingName: "2 cookies", servingGrams: 30, energyKcal: 140, proteinG: 2, carbsG: 20, fatG: 6, sodiumMg: 95 });
  assert.deepEqual(d.serving, { name: "2 cookies", massKg: 0.03 });
  assert.equal(d.perServing.energyKcal, 140);
  assert.equal(d.perServing.proteinKg, 0.002);
  assert.equal(d.perServing.sodiumKg, 0.000095);
  assert.equal(d.perServing.fiberKg, null);
});

test("per-100 g label scales to the serving size", () => {
  const d = labelDraft({ ...blank, basis: "100g", servingName: "1 bar", servingGrams: 40, energyKcal: 450, fatG: 20 });
  assert.equal(d.perServing.energyKcal, 180);
  assert.equal(d.perServing.fatKg, 0.008);
});

test("per-100 g label with no serving size uses 100 g", () => {
  const d = labelDraft({ ...blank, basis: "100g", energyKj: 1046 });
  assert.deepEqual(d.serving, { name: "100 g", massKg: 0.1 });
  assert.equal(d.perServing.energyKcal, 250);
});

test("missing serving size stays empty for the person to fill", () => {
  const d = labelDraft({ ...blank, servingName: " 1 cup ", energyKcal: 120 });
  assert.deepEqual(d.serving, { name: "1 cup", massKg: null });
});

test("barcode keeps digits only and must look like one", () => {
  assert.equal(labelDraft({ ...blank, barcode: "0 12345 67890 5" }).barcode, "012345678905");
  assert.equal(labelDraft({ ...blank, barcode: "123" }).barcode, null);
});

test("meal weights round to a sensible serving", async () => {
  const { servingKg } = await import("../src/lib/meal.ts");
  assert.equal(servingKg(118), 0.12);
  assert.equal(servingKg(12.4), 0.012);
  assert.equal(servingKg(0), 0.001);
  assert.equal(servingKg(5000), 2);
});
