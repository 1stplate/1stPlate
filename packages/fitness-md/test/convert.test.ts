import assert from "node:assert/strict";
import { test } from "node:test";
import { fromHevy, fromStrong, parse, parseCsv, parseLocal, read, stringify } from "../src/index.ts";

const STRONG = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE
2026-11-20 07:15:02,"Push day",1h 5m,"Bench Press (Barbell)",W,95,10,0,0,"","Felt strong, shoulder fine",
2026-11-20 07:15:02,"Push day",1h 5m,"Bench Press (Barbell)",1,185,5,0,0,"Paused reps","Felt strong, shoulder fine",8
2026-11-20 07:15:02,"Push day",1h 5m,"Bench Press (Barbell)",2,185,5,0,0,"","Felt strong, shoulder fine",8.5
2026-11-20 07:15:02,"Push day",1h 5m,"Bench Press (Barbell)",Rest Timer,0,0,0,120,"","Felt strong, shoulder fine",
2026-11-20 07:15:02,"Push day",1h 5m,"Pull Up",1,0,10,0,0,"","Felt strong, shoulder fine",
2026-11-20 07:15:02,"Push day",1h 5m,"Plank",1,0,0,0,90,"","Felt strong, shoulder fine",
2026-11-20 07:15:02,"Push day",1h 5m,"Plank",2,0,0,0,0,"","Felt strong, shoulder fine",
2026-11-22 18:00:00,"Run",30m,"Running",1,0,0,3.1,1720,"","",
`;

test("converts a Strong export", () => {
  const doc = fromStrong(STRONG, { timeZone: "America/Los_Angeles", weightUnit: "lb", distanceUnit: "mi" });
  assert.deepEqual(doc.problems.map((p) => [p.line, p.level]), [[8, "warning"]]);
  assert.equal(doc.source, "Strong");
  const [push, run] = doc.workouts;
  assert.equal(push!.start.toISOString(), "2026-11-20T15:15:02.000Z");
  assert.equal(push!.end!.toISOString(), "2026-11-20T16:20:02.000Z");
  assert.equal(push!.notes, "Felt strong, shoulder fine");
  const [bench, pull, plank] = push!.exercises;
  assert.equal(bench!.restS, 120);
  assert.equal(bench!.notes, "Paused reps");
  assert.deepEqual(bench!.sets.map((s) => [s.type, s.weightKg, s.reps, s.rpe]), [
    ["warmup", 43.091, 10, null],
    ["working", 83.915, 5, 8],
    ["working", 83.915, 5, 8.5],
  ]);
  assert.equal(pull!.tracking, "bodyweight_reps");
  assert.equal(plank!.tracking, "duration");
  assert.equal(plank!.sets.length, 1);
  assert.equal(run!.exercises[0]!.tracking, "distance_duration");
  assert.equal(run!.exercises[0]!.sets[0]!.distanceM, 4988.97);
});

const HEVY = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"
"Push","20 Nov 2026, 07:15","20 Nov 2026, 08:20","Good one","Bench Press (Barbell)",,"",0,"warmup",40,10,,,
"Push","20 Nov 2026, 07:15","20 Nov 2026, 08:20","Good one","Bench Press (Barbell)",,"",1,"normal",80,5,,,8
"Push","20 Nov 2026, 07:15","20 Nov 2026, 08:20","Good one","Bench Press (Barbell)",,"",2,"dropset",60,8,,,
"Push","20 Nov 2026, 07:15","20 Nov 2026, 08:20","Good one","Cable Fly",0,"Slow",0,"normal",15,12,,,
"Push","20 Nov 2026, 07:15","20 Nov 2026, 08:20","Good one","Lateral Raise (Dumbbell)",0,"",0,"failure",8,15,,,
"Push","20 Nov 2026, 07:15","20 Nov 2026, 08:20","Good one","Bench Press (Barbell)",,"",0,"normal",70,10,,,
`;

test("converts a Hevy export", () => {
  const doc = fromHevy(HEVY, { timeZone: "Europe/London" });
  assert.deepEqual(doc.problems, []);
  const [push] = doc.workouts;
  assert.equal(push!.start.toISOString(), "2026-11-20T07:15:00.000Z");
  assert.equal(push!.end!.toISOString(), "2026-11-20T08:20:00.000Z");
  assert.equal(push!.notes, "Good one");
  assert.deepEqual(push!.exercises.map((e) => [e.name, e.superset, e.sets.length]), [
    ["Bench Press (Barbell)", null, 3],
    ["Cable Fly", "0", 1],
    ["Lateral Raise (Dumbbell)", "0", 1],
    ["Bench Press (Barbell)", null, 1],
  ]);
  assert.deepEqual(push!.exercises[0]!.sets.map((s) => s.type), ["warmup", "working", "drop"]);
  assert.equal(push!.exercises[1]!.notes, "Slow");
  assert.equal(push!.exercises[2]!.sets[0]!.type, "failure");
});

test("conversions write valid fitness.md", () => {
  for (const text of [STRONG, HEVY]) {
    const { doc } = read(text, { timeZone: "UTC", weightUnit: "lb", distanceUnit: "mi" });
    const back = parse(stringify(doc));
    assert.deepEqual(back.problems, []);
    assert.equal(back.workouts.length, doc.workouts.length);
  }
});

test("reports missing columns and bad dates", () => {
  assert.match(fromHevy('"title","start_time"\n"A","x"\n').problems[0]!.message, /missing columns: exercise_title/);
  const doc = fromStrong("Date,Workout Name,Exercise Name,Set Order,Weight,Reps\nyesterday,A,Squat,1,100,5\n");
  assert.deepEqual(doc.problems.map((p) => p.line), [2]);
});

test("parses CSV quoting and semicolons", () => {
  assert.deepEqual(parseCsv('a;b\n"x;1";"say ""hi"""\n'), [["a", "b"], ["x;1", 'say "hi"']]);
  assert.deepEqual(parseCsv("a,b\r\n1,\r\n"), [["a", "b"], ["1", ""]]);
});

test("parses export dates", () => {
  assert.equal(parseLocal("Nov 20, 2026, 7:15 PM", "UTC")!.toISOString(), "2026-11-20T19:15:00.000Z");
  assert.equal(parseLocal("2026-03-08 02:30", "America/New_York")!.toISOString(), "2026-03-08T07:30:00.000Z");
  assert.equal(parseLocal("31 Feb 2026, 07:00", "UTC"), null);
});

test("an exercise that mixes kinds doesn't block the import", () => {
  const head = "Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds\n";
  const row = (name: string, order: number, values: string) => `2026-11-20 07:15:02,Gym,1h,${name},${order},${values}\n`;
  const doc = fromStrong(
    head + row("Run", 1, "0,0,5,1500") + row("Run", 2, "0,0,0,600") + row("Plank", 1, "20,5,0,0") + row("Plank", 2, "0,0,0,60") + row("Plank", 3, "0,0,0,60"),
  );
  assert.deepEqual(doc.problems.map((p) => p.level), ["warning"]);
  const [run, plank] = doc.workouts[0]!.exercises;
  assert.deepEqual([run!.tracking, run!.sets.length], ["distance_duration", 2]);
  assert.deepEqual([plank!.tracking, plank!.sets.length], ["duration", 2]);
});
