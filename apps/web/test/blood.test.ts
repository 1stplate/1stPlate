import assert from "node:assert/strict";
import { test } from "node:test";
import { displayUnit, flagOf, formatRange, fromStored, MARKER_KEYS, MARKERS, markerInfo, parseBloodMetric, toStored } from "../src/lib/blood.ts";

const close = (a: number, b: number, tolerance = 0.01) => assert.ok(Math.abs(a - b) <= tolerance, `${a} ≉ ${b}`);

test("blood: units convert both ways, A1C with its offset", () => {
  const ldl = markerInfo("ldl", null);
  const mgdl = ldl.units.find((u) => u.name === "mg/dL")!;
  close(toStored(100, mgdl), 2.586);
  close(fromStored(toStored(130, mgdl), mgdl), 130);
  const a1c = markerInfo("a1c", null);
  const mmol = a1c.units.find((u) => u.name === "mmol/mol")!;
  close(toStored(48, mmol), 6.54);
  close(fromStored(6.5, mmol), 47.5, 0.1);
});

test("blood: every marker stores in a unit with factor 1, and its range fits under its max", () => {
  for (const key of MARKER_KEYS) {
    const m = MARKERS[key];
    assert.equal(m.units[0].factor, 1, key);
    for (const r of "female" in m.range ? [m.range.female, m.range.male] : [m.range])
      for (const v of r) if (v !== null) assert.ok(v < m.max, key);
  }
});

test("blood: flags, ranges by sex, and the unit shown", () => {
  assert.equal(flagOf(3, [null, 2.59]), "high");
  assert.equal(flagOf(1, [1.04, null]), "low");
  assert.equal(flagOf(5, [3.9, 5.6]), "normal");
  assert.equal(flagOf(5, [null, null]), null);
  assert.deepEqual(markerInfo("ferritin", "female").range, [15, 150]);
  assert.deepEqual(markerInfo("ferritin", null).range, [null, null]);
  const hdl = markerInfo("hdl", null);
  assert.equal(displayUnit(hdl, "imperial").name, "mg/dL");
  assert.equal(displayUnit(hdl, "metric").name, "mmol/L");
  assert.equal(formatRange(hdl.range, displayUnit(hdl, "imperial")), "> 40");
  assert.equal(formatRange(markerInfo("glucose", null).range, displayUnit(hdl, "metric")), "3.9–5.6");
});

test("blood: metrics parse to a marker or a custom id", () => {
  assert.deepEqual(parseBloodMetric("blood:ldl"), { key: "ldl" });
  assert.deepEqual(parseBloodMetric("blood:custom:abc"), { customId: "abc" });
  assert.equal(parseBloodMetric("blood:nope"), null);
  assert.equal(parseBloodMetric("body_mass"), null);
});
