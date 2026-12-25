import assert from "node:assert/strict";
import { test } from "node:test";
import { detect, parse, read, stringify } from "../src/index.ts";
import { parseDuration } from "../src/time.ts";

const EXAMPLE = `---
format: fitness.md/0.1
source: Strong
weight_unit: lb
distance_unit: mi
timezone: America/Los_Angeles
---

# 2026-11-20 07:15 Push day
Duration: 1h 5m
> Felt strong. Shoulder fine.

## Bench Press (Barbell)
Rest: 2m
- W 95 × 10
- 185 × 5 @8
- 185 × 5 @8.5
- 185 × 4 @10
- D 135 × 10

## Incline Dumbbell Press
Superset: A
- 50 × 10
- 50 × 9

## Cable Fly
Superset: A
- 30 × 12
- 30 × 12
- [ ] 30 × 12

## Plank
- 1:30
- 1:15

# 2026-11-21 Easy run
## Running
- 3.1 mi in 28:40

# Measurements
- 2026-11-20 06:50 weight 182.4 lb
- 2026-11-20 06:50 body fat 18.5%
`;

test("reads the spec's example", () => {
  const doc = parse(EXAMPLE);
  assert.deepEqual(doc.problems, []);
  assert.equal(doc.source, "Strong");
  assert.equal(doc.workouts.length, 2);

  const [push, run] = doc.workouts;
  assert.equal(push!.name, "Push day");
  // 07:15 in Los Angeles in November is 15:15 UTC.
  assert.equal(push!.start.toISOString(), "2026-11-20T15:15:00.000Z");
  assert.equal(push!.end!.toISOString(), "2026-11-20T16:20:00.000Z");
  assert.equal(push!.notes, "Felt strong. Shoulder fine.");

  const bench = push!.exercises[0]!;
  assert.equal(bench.tracking, "weight_reps");
  assert.equal(bench.restS, 120);
  assert.deepEqual(
    bench.sets.map((s) => [s.type, s.weightKg, s.reps, s.rpe]),
    [
      ["warmup", 43.091, 10, null],
      ["working", 83.915, 5, 8],
      ["working", 83.915, 5, 8.5],
      ["working", 83.915, 4, 10],
      ["drop", 61.235, 10, null],
    ],
  );
  assert.equal(push!.exercises[1]!.superset, "A");
  assert.equal(push!.exercises[2]!.sets[2]!.done, false);
  assert.equal(push!.exercises[3]!.tracking, "duration");
  assert.deepEqual(push!.exercises[3]!.sets.map((s) => s.durationS), [90, 75]);

  assert.equal(run!.name, "Easy run");
  assert.equal(run!.start.toISOString(), "2026-11-21T20:00:00.000Z");
  assert.equal(run!.end, null);
  assert.equal(run!.exercises[0]!.tracking, "distance_duration");
  assert.deepEqual([run!.exercises[0]!.sets[0]!.distanceM, run!.exercises[0]!.sets[0]!.durationS], [4988.97, 1720]);

  assert.deepEqual(
    doc.measurements.map((m) => [m.metric, m.value, m.at.toISOString()]),
    [
      ["body_mass", 82.735, "2026-11-20T14:50:00.000Z"],
      ["body_fat", 0.185, "2026-11-20T14:50:00.000Z"],
    ],
  );
});

test("survives a round trip", () => {
  const doc = parse(EXAMPLE);
  const again = parse(stringify(doc, { timeZone: "America/Los_Angeles", weightUnit: "lb", distanceUnit: "mi" }));
  assert.deepEqual(again.problems, []);
  const strip = (d: typeof doc) => JSON.parse(JSON.stringify({ ...d, problems: [] }, (k, v) => (k === "line" ? undefined : v)));
  assert.deepEqual(strip(again), strip(doc));
});

test("reads templates", () => {
  const doc = parse(`---
format: fitness.md/0.1
---
# Template: Push A
Folder: 5/3/1
> Heavy day

## Bench Press (Barbell)
Rest: 3m
Progression: 2.5 kg
- W 60 × 10
- 100 × 5 @8
- 90 × 8-10

## Pull-Up
- × 8-12
- +10 kg × 6
- -20 × 8
`);
  assert.deepEqual(doc.problems, []);
  const [t] = doc.templates;
  assert.equal(t!.name, "Push A");
  assert.equal(t!.folder, "5/3/1");
  assert.equal(t!.notes, "Heavy day");
  const [bench, pull] = t!.exercises;
  assert.equal(bench!.progressionKg, 2.5);
  assert.deepEqual(bench!.sets[2], { type: "working", weightKg: 90, repsMin: 8, repsMax: 10, durationS: null, distanceM: null, rpe: null });
  assert.equal(pull!.tracking, "bodyweight_reps");
  assert.deepEqual(pull!.sets.map((s) => [s.weightKg, s.repsMin, s.repsMax]), [[null, 8, 12], [10, 6, 6], [-20, 8, 8]]);
});

test("reports problems by line and never drops them", () => {
  const doc = parse(`---
format: fitness.md/0.1
colour: blue
---
# 2026-13-40 Bad date
## Squat
- 100 × 5

# 2026-11-20 Mixed
## Row
- 50 × 10
- 2 km
- 100
- 80 × 5 @12
Rest: often
- 8-12 reps
gibberish
# Measurements
- 2026-11-20 steps 9000
`);
  assert.deepEqual(
    doc.problems.map((p) => [p.line, p.level]),
    [
      [3, "warning"],
      [5, "error"],
      [13, "error"],
      [14, "error"],
      [15, "error"],
      [16, "error"],
      [17, "error"],
      [10, "error"],
      [19, "warning"],
    ],
  );
  assert.equal(doc.workouts.length, 1);
});

test("needs front matter and a known version", () => {
  assert.match(parse("# 2026-11-20 Run\n").problems[0]!.message, /front matter/);
  assert.match(parse("---\nformat: fitness.md/9\n---\n").problems[0]!.message, /isn't a version/);
});

test("reads explicit offsets, end times and comments", () => {
  const doc = parse(`---
format: fitness.md/0.1
timezone: Europe/London
---
<!-- exported
by hand -->
# 2026-07-01T23:30+02:00 Late
End: 00:45
## Plank
- 60s
`);
  assert.deepEqual(doc.problems, []);
  assert.equal(doc.workouts[0]!.start.toISOString(), "2026-07-01T21:30:00.000Z");
  assert.equal(doc.workouts[0]!.end!.toISOString(), "2026-07-01T22:45:00.000Z");
  assert.equal(doc.workouts[0]!.line, 7);
});

test("detects formats", () => {
  assert.equal(detect(EXAMPLE), "fitness-md");
  assert.equal(detect('"title","start_time","end_time","exercise_title"\n'), "hevy");
  assert.equal(detect("Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps\n"), "strong");
  assert.equal(read("hello").format, null);
});

test("hostile input parses quickly", () => {
  const head = "---\nformat: fitness.md/0.1\n---\n\n# 2026-11-20 Push\n## Bench Press\n";
  const start = performance.now();
  const long = parse(`${head}- 1${" ".repeat(200_000)}x\n`);
  parse(`${head}${"<!--".repeat(100_000)}\n`);
  const gap = `- 2026-11-20${" ".repeat(480)}a${" ".repeat(480)}x\n`;
  parse(`---\nformat: fitness.md/0.1\n---\n\n# Measurements\n${gap.repeat(20)}`);
  parseDuration(`1${" ".repeat(40_000)}x`);
  assert.ok(performance.now() - start < 1000);
  assert.ok(long.problems.some((p) => p.message.startsWith("Line is longer")));
});

test("comments are blanked, keeping line numbers; an unclosed one stays", () => {
  const doc = parse("---\nformat: fitness.md/0.1\n---\n<!-- a\nb -->\n# nope <!--");
  assert.ok(doc.problems.every((p) => p.line !== 4 && p.line !== 5));
});
