import assert from "node:assert/strict";
import { before, test } from "node:test";
import { type Client, signUp } from "./client.ts";

let me: Client;
let other: Client;
before(async () => {
  [me, other] = await Promise.all([signUp(), signUp()]);
  assert.equal((await me.call("PATCH", "/profile", { sex: "male" })).status, 200);
});

const close = (a: number, b: number, tolerance = 0.01) => assert.ok(Math.abs(a - b) <= tolerance, `${a} ≉ ${b}`);

test("blood: a draw converts units, flags results and can be replaced and deleted", async () => {
  const made = await me.call("POST", "/blood/draws", {
    day: "2026-11-02",
    lab: "Quest",
    results: [
      { metric: "blood:ldl", value: 130, unit: "mg/dL" },
      { metric: "blood:hdl", value: 1.5, unit: "mmol/L" },
      { metric: "blood:a1c", value: 48, unit: "mmol/mol" },
      { metric: "blood:ferritin", value: 20, unit: "ng/mL", low: 10, high: 300 },
      { metric: "blood:testosterone", value: 250, unit: "ng/dL" },
    ],
  });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const by = (m: string) => made.body.results.find((r: { metric: string }) => r.metric === m);
  close(by("blood:ldl").value, 3.36);
  assert.equal(by("blood:ldl").unit, "mmol/L");
  assert.equal(by("blood:ldl").flag, "high");
  assert.deepEqual(by("blood:ldl").entered, { value: 130, unit: "mg/dL" });
  assert.equal(by("blood:hdl").flag, "normal");
  close(by("blood:a1c").value, 6.54);
  // The lab's range wins over the built-in one (30–400 for men).
  assert.equal(by("blood:ferritin").flag, "normal");
  assert.deepEqual(by("blood:ferritin").labRange, [10, 300]);
  // Built-in range by sex: 9.2–31.8 nmol/L for men.
  assert.equal(by("blood:testosterone").flag, "low");

  const id = made.body.id;
  assert.equal((await other.call("GET", `/blood/draws/${id}`)).status, 404, "someone else's draw is not found");

  const replaced = await me.call("PUT", `/blood/draws/${id}`, { day: "2026-11-03", results: [{ metric: "blood:ldl", value: 2, unit: "mmol/L" }] });
  assert.equal(replaced.status, 200, JSON.stringify(replaced.body));
  assert.equal(replaced.body.results.length, 1);
  assert.equal(replaced.body.lab, null);
  assert.equal(replaced.body.results[0].flag, "normal");

  // Results are measurements, so the metric reads like any other.
  const series = await me.call("GET", "/measurements?metric=blood:ldl");
  assert.equal(series.status, 200);
  assert.equal(series.body.length, 1);
  assert.equal(series.body[0].value, 2);

  assert.equal((await me.call("DELETE", `/blood/draws/${id}`)).status, 204);
  assert.equal((await me.call("GET", `/blood/draws/${id}`)).status, 404);
  assert.equal((await me.call("GET", "/measurements?metric=blood:ldl")).body.length, 0);
});

test("blood: bad results are refused", async () => {
  const post = (results: unknown[]) => me.call("POST", "/blood/draws", { day: "2026-11-02", results });
  assert.equal((await post([{ metric: "blood:nope", value: 1, unit: "mmol/L" }])).body.error, "unknown_marker");
  assert.equal((await post([{ metric: "blood:ldl", value: 1, unit: "furlongs" }])).body.error, "unknown_unit");
  assert.equal((await post([{ metric: "blood:ldl", value: 9000, unit: "mmol/L" }])).body.error, "value_out_of_range");
  assert.equal((await post([{ metric: "blood:ldl", value: 1, unit: "mmol/L" }, { metric: "blood:ldl", value: 2, unit: "mmol/L" }])).status, 400);
  assert.equal((await post([])).status, 400);
});

test("blood: custom markers log, flag, and take others' results with them when deleted", async () => {
  const marker = await me.call("POST", "/blood/markers", { name: "Homocysteine", unit: "µmol/L", high: 15 });
  assert.equal(marker.status, 201, JSON.stringify(marker.body));
  const metric = marker.body.metric;
  assert.ok((await me.call("GET", "/blood/markers")).body.some((m: { metric: string }) => m.metric === metric));
  assert.ok(!(await other.call("GET", "/blood/markers")).body.some((m: { metric: string }) => m.metric === metric));

  const theirs = await other.call("POST", "/blood/draws", { day: "2026-11-02", results: [{ metric, value: 10, unit: "µmol/L" }] });
  assert.equal(theirs.body.error, "unknown_marker", "someone else's marker can't be used");

  const draw = await me.call("POST", "/blood/draws", { day: "2026-11-02", results: [{ metric, value: 18, unit: "µmol/L" }] });
  assert.equal(draw.status, 201, JSON.stringify(draw.body));
  assert.equal(draw.body.results[0].flag, "high");
  assert.equal(draw.body.results[0].label, "Homocysteine");

  assert.equal((await me.call("DELETE", `/blood/markers/${marker.body.id}`)).status, 204);
  assert.equal((await me.call("GET", `/blood/draws/${draw.body.id}`)).body.results.length, 0);
});

test("blood: a goal on a marker tracks the latest result", async () => {
  await me.call("POST", "/blood/draws", { day: "2026-12-01", results: [{ metric: "blood:vitamin_d", value: 50, unit: "nmol/L" }] });
  const goal = await me.call("POST", "/goals", { kind: "measurement", metric: "blood:vitamin_d", target: 100 });
  assert.equal(goal.status, 201, JSON.stringify(goal.body));
  assert.equal(goal.body.current, 50);
  assert.equal(goal.body.marker.label, "Vitamin D (25-OH)");
  assert.equal(goal.body.direction, "up");
  assert.equal((await me.call("POST", "/goals", { kind: "measurement", metric: "blood:nope", target: 1 })).body.error, "unknown_marker");
  assert.equal((await me.call("POST", "/goals", { kind: "measurement", metric: "blood:ldl", target: 2, pace: 0.01 })).body.error, "pace_not_supported");
});
