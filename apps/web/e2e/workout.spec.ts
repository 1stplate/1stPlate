import { expect, test } from "@playwright/test";
import { signUp } from "./sign-up";

test.beforeEach(async ({ context, baseURL }) => signUp(context, baseURL!));

test("log a set and finish a workout", async ({ page }) => {
  await page.goto("/fitness/workout");
  await page.getByRole("button", { name: "Start an empty workout" }).click();

  await page.getByRole("searchbox", { name: "Search exercises" }).fill("bench press");
  await page.getByRole("button", { name: /^Bench Press \(Barbell\)/ }).click();
  await page.getByRole("button", { name: /^Done \(/ }).click();

  await page.getByRole("textbox", { name: "Set 1 kg" }).fill("60");
  await page.getByRole("textbox", { name: "Set 1 Reps" }).fill("8");
  await page.getByRole("button", { name: "Set 1 done" }).click();
  await expect(page.getByText("1 of 1 sets done")).toBeVisible();

  await page.getByRole("button", { name: "Finish workout" }).first().click();
  await page.getByRole("button", { name: "Finish workout" }).last().click();

  // Back on the workout screen, it's the latest workout.
  await expect(page.getByRole("button", { name: "Start an empty workout" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Workout .* 1 set/ })).toBeVisible();
});

test("cancel leaves a template without saving", async ({ page }) => {
  const exercises = await (await page.request.get("/api/v1/exercises")).json();
  const squat = exercises.find((e: { name: string }) => e.name === "Back Squat (Barbell)");
  const res = await page.request.post("/api/v1/templates", { data: { name: "Legs", exercises: [{ exerciseId: squat.id, sets: [{}] }] } });
  const template = await res.json();

  await page.goto(`/fitness/templates/${template.id}`);
  await page.getByRole("textbox", { name: "Name" }).fill("Legs B");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(page).toHaveURL(/\/fitness\/workout$/);

  await page.goto(`/fitness/templates/${template.id}`);
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue("Legs");
});

test("replace an exercise in a template and keep its sets", async ({ page }) => {
  const exercises = await (await page.request.get("/api/v1/exercises")).json();
  const idOf = (name: string) => exercises.find((e: { name: string }) => e.name === name).id;
  const set = { targetRepsMin: 5, targetRepsMax: 8, targetWeightKg: 60, targetRpe: 8 };
  const res = await page.request.post("/api/v1/templates", {
    data: {
      name: "Push",
      exercises: [{ exerciseId: idOf("Back Squat (Barbell)"), restSeconds: 120, progressionKg: 2.5, notes: "Slow", sets: [set, set] }],
    },
  });
  const before = await res.json();
  const saved = async () => (await (await page.request.get(`/api/v1/templates/${before.id}`)).json()).exercises;
  const replace = async (from: string, to: string) => {
    await page.getByRole("button", { name: `Replace ${from}` }).click();
    await page.getByRole("searchbox", { name: "Search exercises" }).fill(to);
    await page.getByRole("button", { name: new RegExp(`^${to.replace(/[()]/g, "\\$&")}.*Choose$`) }).first().click();
    await expect(page.getByRole("heading", { name: to })).toBeVisible();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  };

  await page.goto(`/fitness/templates/${before.id}`);
  await replace("Back Squat (Barbell)", "Bench Press (Barbell)");
  const [bench, ...rest] = await saved();
  expect(rest).toEqual([]);
  // The older template note becomes the exercise's sticky note.
  expect(bench).toEqual({
    ...before.exercises[0],
    exerciseId: idOf("Bench Press (Barbell)"),
    exercise: bench.exercise,
    notes: null,
    stickyNote: "Slow",
  });
  expect(bench.exercise.name).toBe("Bench Press (Barbell)");

  // Tracked differently: reps stay, the weight goes.
  await replace("Bench Press (Barbell)", "Push-Up");
  const [pushUp] = await saved();
  expect(pushUp.sets).toEqual(bench.sets.map((s: object) => ({ ...s, targetWeightKg: null })));
  expect(pushUp.restSeconds).toBe(120);
});

test("reorder, note and preview a template", async ({ page }) => {
  const exercises = await (await page.request.get("/api/v1/exercises")).json();
  const names = ["Back Squat (Barbell)", "Bench Press (Barbell)", "Push-Up"];
  const set = { targetRepsMin: 8, targetRepsMax: 12 };
  const res = await page.request.post("/api/v1/templates", {
    data: {
      name: "Full body",
      exercises: names.map((name) => ({ exerciseId: exercises.find((e: { name: string }) => e.name === name).id, sets: Array(6).fill(set) })),
    },
  });
  const { id } = await res.json();
  await page.goto(`/fitness/templates/${id}`);

  const headings = page.getByRole("listitem").getByRole("heading");
  await expect(headings).toHaveText(names);
  await page.getByRole("button", { name: "+ Sticky note" }).first().click();
  await page.getByRole("textbox", { name: "Sticky note for Back Squat (Barbell)" }).fill("Knees out");

  // Dragging shows only names, so one short move passes both others.
  // Typing the note can scroll the handle off screen.
  const handle = page.getByTitle("Drag to move").first();
  await handle.scrollIntoViewIfNeeded();
  const grip = (await handle.boundingBox())!;
  const x = grip.x + grip.width / 2;
  const y = grip.y + grip.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 10);
  await expect(page.getByRole("textbox", { name: "Set 1 Reps" })).toHaveCount(0);
  await page.mouse.move(x, y + 170, { steps: 5 });
  await page.mouse.up();
  await expect(headings).toHaveText([names[1], names[2], names[0]]);
  await expect(page.getByRole("textbox", { name: "Set 1 Reps" })).toHaveCount(3);

  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const saved = await (await page.request.get(`/api/v1/templates/${id}`)).json();
  expect(saved.exercises.map((e: { stickyNote: string | null }) => e.stickyNote)).toEqual([null, null, "Knees out"]);

  await page.goto("/fitness/workout");
  await page.getByRole("button", { name: "Full body options" }).click();
  await page.getByRole("button", { name: "Preview" }).click();
  const preview = page.getByRole("dialog", { name: "Full body preview" });
  await expect(preview.getByText("6 × 8-12 reps")).toHaveCount(3);
  await preview.getByRole("button", { name: "Close" }).click();
  await expect(preview).toHaveCount(0);

  // Only the exercise with a sticky note shows one.
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByRole("textbox", { name: /^Sticky note for/ })).toHaveCount(1);
  await expect(page.getByRole("textbox", { name: "Sticky note for Back Squat (Barbell)" })).toHaveValue("Knees out");
});
