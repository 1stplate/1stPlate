import assert from "node:assert/strict";
import { test } from "node:test";
import { currentTrend, dailyWeights, expenditure, KCAL_PER_KG, shiftDay, trend } from "../src/lib/expenditure.ts";

const TODAY = "2026-12-18";

/** Every day for `n` days ending yesterday, oldest first. */
const lastDays = (n: number) => Array.from({ length: n }, (_, i) => shiftDay(TODAY, -n + i));

test("one weight a day, the mean of that day's", () => {
  assert.deepEqual(dailyWeights([{ day: "2026-12-02", kg: 80 }, { day: "2026-12-01", kg: 81 }, { day: "2026-12-02", kg: 82 }]), [
    { day: "2026-12-01", kg: 81 },
    { day: "2026-12-02", kg: 81 },
  ]);
});

test("the trend moves a tenth of the way each day, more after a gap", () => {
  const t = trend([{ day: "2026-12-01", kg: 80 }, { day: "2026-12-02", kg: 90 }, { day: "2026-12-12", kg: 70 }]);
  assert.equal(t[0].kg, 80);
  assert.equal(t[1].kg, 81);
  // Ten days at 10% each: 1 - 0.9^10 of the way.
  assert.ok(Math.abs(t[2].kg - (81 + (1 - 0.9 ** 10) * (70 - 81))) < 1e-9);
});

test("steady weight: expenditure is what was eaten", () => {
  const days = lastDays(60);
  const weighIns = days.map((day) => ({ day, kg: 80 }));
  const intake = new Map(days.map((d) => [d, 2500]));
  const e = expenditure(TODAY, intake, weighIns);
  assert.equal(e.kcal, 2500);
});

test("losing weight: expenditure is above intake", () => {
  const days = lastDays(90);
  // Half a kilo a week, exactly.
  const weighIns = days.map((day, i) => ({ day, kg: 90 - (i * 0.5) / 7 }));
  const intake = new Map(days.map((d) => [d, 2000]));
  const e = expenditure(TODAY, intake, weighIns);
  assert.ok(e.kcal !== null);
  // The trend lags a steady loss by a constant amount, so its slope matches: 550 kcal a day.
  assert.ok(Math.abs(e.kcal - (2000 + (0.5 / 7) * KCAL_PER_KG)) <= 10, `got ${e.kcal}`);
});

test("days with nothing logged are left out, not counted as zero", () => {
  const days = lastDays(40);
  const weighIns = days.map((day) => ({ day, kg: 80 }));
  const intake = new Map(days.filter((_, i) => i % 2 === 0).map((d) => [d, 2400]));
  assert.equal(expenditure(TODAY, intake, weighIns).kcal, 2400);
});

test("too little data says what's missing", () => {
  const days = lastDays(5);
  const e = expenditure(TODAY, new Map(days.map((d) => [d, 2000])), days.slice(0, 2).map((day) => ({ day, kg: 80 })));
  assert.equal(e.kcal, null);
  if (e.kcal !== null) return;
  assert.equal(e.moreFoodDays, 5);
  assert.equal(e.moreWeighIns, 2);
  assert.ok(e.moreSpanDays > 0);
});

test("today doesn't count", () => {
  const days = lastDays(40);
  const intake = new Map([...days.map((d): [string, number] => [d, 2000]), [TODAY, 9000]]);
  assert.equal(expenditure(TODAY, intake, days.map((day) => ({ day, kg: 80 }))).kcal, 2000);
});

test("current trend and its weekly rate", () => {
  assert.equal(currentTrend([]), null);
  const days = lastDays(60);
  const t = currentTrend(days.map((day, i) => ({ day, kg: 80 - i * 0.1 })))!;
  assert.equal(t.day, days.at(-1));
  assert.ok(t.weeklyKg !== null && Math.abs(t.weeklyKg - -0.7) < 0.01, `got ${t.weeklyKg}`);
});

test("a gap in weigh-ins before the window doesn't count as change inside it", () => {
  const days = lastDays(28);
  const weighIns = [{ day: shiftDay(TODAY, -120), kg: 90 }, ...days.map((day) => ({ day, kg: 80 }))];
  assert.equal(expenditure(TODAY, new Map(days.map((d) => [d, 2500])), weighIns).kcal, 2500);
});
