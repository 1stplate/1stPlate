import assert from "node:assert/strict";
import { before, test } from "node:test";
import { type Client, signUp } from "./client.ts";

const HEAD = "Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE\n";
const row = (day: string, weight: number, reps: number) => `${day} 10:00:00,"Push",1h,"Bench Press (Barbell)",1,${weight},${reps},0,0,"","",\n`;

let me: Client;
before(async () => {
  me = await signUp();
});
const run = (text: string, dryRun = false) => me.call("POST", `/import?dryRun=${dryRun}`, { text, format: "strong", weightUnit: "kg" });

test("import: a deleted workout can be imported again; one already there is skipped", async () => {
  const text = HEAD + row("2025-01-01", 100, 5);
  assert.equal((await run(text)).status, 201);
  assert.equal((await run(text)).body.skipped.workouts, 1);

  const list = (await me.call("GET", "/workouts")).body;
  const id = (list.workouts ?? list)[0].id;
  assert.ok((await me.call("DELETE", `/workouts/${id}`)).status < 300);
  const again = await run(text);
  assert.equal(again.status, 201, JSON.stringify(again.body));
  assert.equal(again.body.workouts, 1);
});

test("import: values out of range are skipped with a warning", async () => {
  const res = await run(HEAD + row("2024-01-01", 100, 99_999_999_999) + row("2024-01-02", 100, 5).replace("1h", "99999999999h"));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.sets, 1);
  assert.deepEqual(res.body.problems.map((p: { message: string }) => /out of range/.test(p.message)), [true, true]);
});

test("import: a file over 10 MB with its JSON arrives whole", async () => {
  const text = HEAD + `${row("2023-01-01", 100, 5).trimEnd()}${" ".repeat(20)}\n`.repeat(50) + '"\n'.repeat(3_000_000);
  assert.ok(JSON.stringify({ text }).length > 11 * 1024 * 1024);
  const res = await run(text, true);
  assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 300));
});
