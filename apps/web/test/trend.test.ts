import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_TREND, readTrendSettings, spanDays, trendBars, trendLine, trendSpan } from "../src/lib/trend.ts";

const today = "2026-12-30";
const custom = (from: string, to: string) => trendSpan({ ...DEFAULT_TREND, range: "custom", from, to }, today);

test("a preset range ends today and counts today", () => {
  const span = trendSpan(DEFAULT_TREND, today);
  assert.deepEqual(span, { from: "2026-12-01", to: today });
  assert.equal(spanDays(span), 30);
});

test("custom dates stay in order, up to today and within a year", () => {
  assert.deepEqual(custom("2026-11-01", "2026-11-10"), { from: "2026-11-01", to: "2026-11-10" });
  assert.deepEqual(custom("2026-11-20", "2026-11-10"), { from: "2026-11-10", to: "2026-11-10" });
  assert.equal(custom("2026-12-01", "2027-05-01").to, today);
  assert.equal(spanDays(custom("0002-01-01", today)), 366);
  assert.deepEqual(custom("", ""), { from: "2026-12-01", to: today });
});

test("bad saved settings fall back to the defaults", () => {
  assert.deepEqual(readTrendSettings(null), DEFAULT_TREND);
  assert.deepEqual(readTrendSettings("nope"), DEFAULT_TREND);
  assert.deepEqual(readTrendSettings('{"range":"7","line":false}'), { ...DEFAULT_TREND, line: false });
});

test("short ranges have a bar a day, long ones a bar a week", () => {
  const values = [
    { day: "2026-12-24", value: 1 },
    { day: "2026-12-29", value: 2, note: "late" },
  ];
  const daily = trendBars(values, { from: "2026-12-01", to: today });
  assert.equal(daily.length, 30);
  assert.equal(daily.at(-2)!.value, 2);
  assert.equal(daily.at(-1)!.value, null);

  const weekly = trendBars(values, { from: "2026-10-02", to: today });
  assert.equal(weekly.length, 13);
  assert.deepEqual(weekly.at(-1), { from: "2026-12-24", to: today, value: 1.5, count: 2, lastDay: "2026-12-29", note: true });
  assert.equal(weekly[0]!.from, "2026-10-02");
});

test("the trend line fits the logged days and needs three", () => {
  // It covers the logged days only, not the empty ones around them.
  const span = { from: "2026-11-30", to: "2026-12-05" };
  const values = [1, 2, 4].map((n) => ({ day: `2026-12-0${n}`, value: n * 10 }));
  const line = trendLine(values, span)!;
  assert.deepEqual(line.map((p) => [p.x, Math.round(p.y * 1e6) / 1e6]), [[1, 10], [4, 40]]);
  assert.equal(trendLine(values.slice(1), span), null);
});
