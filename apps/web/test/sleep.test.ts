import assert from "node:assert/strict";
import { test } from "node:test";
import { bedtimeShift, formatHours, minutesAfterNoon, scoreSleep, sleepNeed } from "../src/lib/sleep.ts";

const H = 3600;
const night = { inBedS: 8 * H, awakeS: null, quality: null, deepS: null, remS: null, bedtimeShiftMin: null };

test("enough sleep and nothing else logged scores 100", () => {
  assert.deepEqual(scoreSleep(night, 35), { score: 100, parts: [{ part: "duration", score: 100 }] });
});

test("short sleep scores lower, and nothing three hours short", () => {
  assert.equal(scoreSleep({ ...night, inBedS: 5.5 * H }, 35).score, 50);
  assert.equal(scoreSleep({ ...night, inBedS: 4 * H }, 35).score, 0);
  // Teens need an hour more.
  assert.ok(scoreSleep({ ...night, inBedS: 7 * H }, 15).score < 100);
  assert.deepEqual(sleepNeed(70), [7, 8]);
});

test("time awake counts against time asleep and efficiency", () => {
  const s = scoreSleep({ ...night, awakeS: 2 * H }, 35);
  const parts = Object.fromEntries(s.parts.map((p) => [p.part, p.score]));
  assert.equal(parts.duration, 67);
  assert.equal(parts.efficiency, 40);
  // 45 and 15 parts of 60.
  assert.equal(s.score, 60);
});

test("every part at its best is 100", () => {
  const s = scoreSleep({ inBedS: 8.5 * H, awakeS: 0.4 * H, quality: 5, deepS: 1.8 * H, remS: 2 * H, bedtimeShiftMin: -10 }, 35);
  assert.equal(s.score, 100);
  assert.equal(s.parts.length, 5);
});

test("bedtimes either side of midnight average correctly", () => {
  assert.equal(minutesAfterNoon("23:30"), 690);
  assert.equal(minutesAfterNoon("00:30"), 750);
  assert.equal(bedtimeShift(minutesAfterNoon("01:00"), ["23:30", "00:30", "00:00"].map(minutesAfterNoon)), 60);
  assert.equal(bedtimeShift(700, [700, 700]), null);
});

test("hours read plainly", () => {
  assert.equal(formatHours(7.5 * H), "7h 30m");
  assert.equal(formatHours(8 * H), "8h");
  assert.equal(formatHours(1200), "20m");
});
