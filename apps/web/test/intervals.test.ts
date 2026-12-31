import assert from "node:assert/strict";
import { test } from "node:test";
import { type Intervals, intervalState, planLabel, planLength, stepAt, supersetFrom, supersetGroups } from "../src/lib/intervals.ts";

const timer = (names: string, plan: { work: number; rest: number; rounds: number }): Intervals => ({
  ...plan,
  id: "t",
  rows: [...names].map((name) => ({ id: name, name })),
  startedAt: 0,
  pausedAt: null,
  pausedMs: 0,
  logged: 0,
});
/** Where it is `s` seconds after the 5 second countdown. */
const at = (iv: Intervals, s: number) => {
  const state = intervalState(iv, (s + 5) * 1000);
  const { row, round } = stepAt(iv, state.step);
  return [state.phase, row.name, round + 1, state.left, state.workDone];
};

test("an EMOM steps through the superset each round", () => {
  const iv = timer("ABCD", { work: 60, rest: 0, rounds: 5 });
  assert.equal(planLength(iv, 4), 20 * 60);
  assert.equal(intervalState(iv, 0).phase, "ready");
  assert.deepEqual(at(iv, 0), ["work", "A", 1, 60, 0]);
  assert.deepEqual(at(iv, 60), ["work", "B", 1, 60, 1]);
  assert.deepEqual(at(iv, 239), ["work", "D", 1, 1, 3]);
  assert.deepEqual(at(iv, 240), ["work", "A", 2, 60, 4]);
  assert.deepEqual(at(iv, 1199), ["work", "D", 5, 1, 19]);
  assert.deepEqual(at(iv, 1200), ["done", "D", 5, 0, 20]);
});

test("rest comes after each exercise, but not the last", () => {
  const iv = timer("AB", { work: 40, rest: 20, rounds: 2 });
  assert.equal(planLength(iv, 2), 220);
  assert.deepEqual(at(iv, 40), ["rest", "A", 1, 20, 1]);
  assert.deepEqual(at(iv, 60), ["work", "B", 1, 40, 1]);
  assert.deepEqual(at(iv, 220), ["done", "B", 2, 0, 4]);
});

test("one exercise alone repeats", () => {
  const iv = timer("A", { work: 30, rest: 30, rounds: 3 });
  assert.deepEqual(at(iv, 60), ["work", "A", 2, 30, 1]);
  assert.deepEqual(at(iv, 150), ["done", "A", 3, 0, 3]);
});

test("paused time does not count", () => {
  const iv = { ...timer("AB", { work: 60, rest: 0, rounds: 1 }), pausedAt: 35_000 };
  assert.deepEqual(at(iv, 500), ["work", "A", 1, 30, 0]);
});

test("supersets are two or more in a row with the same group", () => {
  const list = [null, 1, 1, 2, 3, 3, 3].map((supersetGroup) => ({ supersetGroup }));
  assert.deepEqual(list.map((_, i) => supersetFrom(list, i).length), [0, 2, 0, 0, 3, 0, 0]);
  assert.deepEqual([...supersetGroups(list)], [1, 3]);
});

test("a plan in short", () => {
  assert.equal(planLabel({ work: 60, rest: 0, rounds: 5 }), "1:00 on × 5");
  assert.equal(planLabel({ work: 40, rest: 20, rounds: 3 }), "0:40 on, 0:20 off × 3");
});
