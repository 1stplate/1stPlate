import { expect, type Page, test } from "@playwright/test";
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
  await page.getByRole("button", { name: "Discard" }).click();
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
    await page.getByRole("button", { name: "Save", exact: true }).click();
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
  // A long press on the handle must not select text on iOS.
  expect(await handle.evaluate((el) => el.dispatchEvent(new Event("touchstart", { bubbles: true, cancelable: true })))).toBe(false);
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

  await page.getByRole("button", { name: "Save", exact: true }).click();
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

/** Starts a workout with one bench press set of 100 kg and opens it. */
async function openWorkout(page: Page) {
  const exercises = await (await page.request.get("/api/v1/exercises")).json();
  const idOf = (name: string) => exercises.find((e: { name: string }) => e.name === name).id as string;
  const { id } = await (await page.request.post("/api/v1/workouts", { data: { name: "Push" } })).json();
  const bench = { exerciseId: idOf("Bench Press (Barbell)"), sets: [{ weightKg: 100, reps: 5 }] };
  const read = async () => (await page.request.get(`/api/v1/workouts/${id}`)).json();
  const save = (exercises: object[]) => page.request.put(`/api/v1/workouts/${id}`, { data: { name: "Push", exercises } });
  await save([bench]);
  await page.goto("/fitness/workout");
  await expect(page.getByRole("textbox", { name: "Set 1 kg" })).toHaveValue("100");
  return { idOf, read, save };
}

test("a set ticked just before leaving the screen is saved", async ({ page }) => {
  const { read } = await openWorkout(page);
  await page.getByRole("button", { name: "Set 1 done" }).click();
  await page.getByRole("link", { name: "Profile" }).first().click();
  await expect.poll(async () => (await read()).exercises[0].sets[0].completedAt).not.toBeNull();
});

test("changing units leaves the weights in an open workout alone", async ({ page }) => {
  const { read } = await openWorkout(page);
  await page.getByRole("link", { name: "Profile" }).first().click();
  await page.waitForURL(/\/profile/);
  const units = page.locator("section").filter({ has: page.getByRole("heading", { name: "Units and time zone" }) }).last();
  await units.getByRole("button", { name: "Edit" }).click();
  await units.getByRole("combobox", { name: "Units" }).selectOption("imperial");
  await units.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("combobox", { name: "Units" })).toHaveCount(0);
  await page.goBack();
  const weight = page.getByRole("textbox", { name: "Set 1 lb" });
  await expect(weight).toHaveValue("220.46");
  await page.getByRole("button", { name: "Set 1 done" }).click();
  await expect.poll(async () => (await read()).exercises[0].sets[0].completedAt).not.toBeNull();
  expect((await read()).exercises[0].sets[0].weightKg).toBeCloseTo(100, 1);
});

test("an exercise added elsewhere survives a change made here", async ({ page }) => {
  const { idOf, read, save } = await openWorkout(page);
  const { exercises } = await read();
  await save([...exercises, { exerciseId: idOf("Push-Up"), sets: [{ reps: 12 }] }]);
  await page.getByRole("textbox", { name: "Set 1 kg" }).fill("105");
  await expect(page.getByRole("heading", { name: "Push-Up" })).toBeVisible();
  await expect.poll(async () => (await read()).exercises.map((e: { sets: { weightKg: number }[] }) => e.sets[0].weightKg)).toEqual([105, null]);
});

test("a template card opens its preview, its name opens the editor, and Move to lists folders", async ({ page }) => {
  await page.request.post("/api/v1/templates", { data: { name: "Leg day", exercises: [] } });
  await page.request.post("/api/v1/templates/folders", { data: { name: "Winter" } });
  await page.goto("/fitness/workout");

  await page.getByText("No exercises yet").click();
  const preview = page.getByRole("dialog", { name: "Leg day preview" });
  await expect(preview).toBeVisible();
  await preview.getByRole("button", { name: "Close" }).click();

  const menu = page.getByRole("menu");
  await page.getByRole("button", { name: "Leg day options" }).click();
  await expect(menu.getByRole("button", { name: "Winter" })).toHaveCount(0);
  await menu.getByRole("button", { name: "Move to" }).click();
  await expect(menu.getByRole("button", { name: "Delete" })).toHaveCount(0);
  await menu.getByRole("button", { name: "Winter" }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Winter (1)" })).toBeVisible();
  await expect(preview).toHaveCount(0);

  await page.getByRole("link", { name: "Leg day" }).click();
  await expect(page).toHaveURL(/\/fitness\/templates\/[0-9a-f-]+$/);
});

test("the template editor's buttons stay on one row", async ({ page, isMobile }) => {
  const { id } = await (await page.request.post("/api/v1/templates", { data: { name: "Leg day", exercises: [] } })).json();
  // A narrow phone, in the theme with the most padding.
  if (isMobile) await page.setViewportSize({ width: 360, height: 740 });
  await page.request.patch("/api/v1/profile", { data: { theme: "glass" } });
  await page.goto(`/fitness/templates/${id}`);
  const bar = page.locator("[data-action-bar]");
  const rows = async () => new Set(await bar.getByRole("button").evaluateAll((all) => all.map((b) => Math.round(b.getBoundingClientRect().top)))).size;
  await expect(bar.getByRole("button")).toHaveText(["Save", "Close", "Duplicate", "Delete"]);
  expect(await rows()).toBe(1);
  await bar.getByRole("button", { name: "Delete" }).click();
  await expect(bar.getByRole("button")).toHaveText(["Save", "Close", "Yes, delete", "Keep"]);
  expect(await rows()).toBe(1);
});

test("the template editor says Close, or Cancel with unsaved changes", async ({ page }) => {
  const { id } = await (await page.request.post("/api/v1/templates", { data: { name: "Leg day", exercises: [] } })).json();
  await page.goto(`/fitness/templates/${id}`);
  const bar = page.locator("[data-action-bar]");
  await expect(bar.getByRole("button", { name: "Close" })).toBeVisible();
  await page.getByRole("textbox", { name: "Name" }).fill("Leg day B");
  await expect(bar.getByRole("button", { name: "Cancel" })).toBeVisible();
  await bar.getByRole("button", { name: "Save" }).click();
  await expect(bar.getByRole("button")).toHaveText(["Saved", "Close", "Duplicate", "Delete"]);
  await bar.getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(/\/fitness\/workout$/);
});

test("select workouts in history to edit, delete or clear them", async ({ page }) => {
  for (const name of ["One", "Two", "Three"]) {
    const { id } = await (await page.request.post("/api/v1/workouts", { data: { name } })).json();
    await page.request.post(`/api/v1/workouts/${id}/finish`, { data: {} });
  }
  await page.goto("/fitness/history");
  await expect(page.getByRole("checkbox")).toHaveCount(0);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: /^One/ }).check();
  await page.getByRole("checkbox", { name: /^Two/ }).check();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("textbox", { name: "New name" }).fill("Push");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("link", { name: /^Push/ })).toHaveCount(2);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: /^Three/ }).check();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByRole("link", { name: /^Three/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Push/ })).toHaveCount(2);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("button", { name: "Clear all…" }).click();
  const clear = page.getByRole("button", { name: "Clear all history" });
  await expect(clear).toBeDisabled();
  await page.getByRole("textbox", { name: "Type DELETE to confirm" }).fill("DELETE");
  await clear.click();
  await expect(page.getByText("No finished workouts yet.")).toBeVisible();
});

test("an EMOM steps through a superset and ticks each exercise's set", async ({ page }) => {
  const exercises = await (await page.request.get("/api/v1/exercises")).json();
  const names = ["Uppercut", "Push-Up", "Nordic Curl", "Nordic Extension"];
  const res = await page.request.post("/api/v1/templates", {
    data: {
      name: "EMOM",
      exercises: names.map((name) => ({
        exerciseId: exercises.find((e: { name: string }) => e.name === name).id,
        supersetGroup: 1,
        // The last has no reps to log.
        sets: [name === "Nordic Extension" ? {} : { targetRepsMin: 10, targetRepsMax: 10 }],
      })),
    },
  });
  const { id } = await res.json();

  // Set in the template editor, and still there after saving.
  await page.goto(`/fitness/templates/${id}`);
  await page.getByRole("button", { name: "Set superset intervals" }).click();
  await expect(page.getByText("Total 20:00")).toBeVisible();
  await page.getByRole("button", { name: "Set intervals", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const saved = await (await page.request.get(`/api/v1/templates/${id}`)).json();
  expect(saved.supersets).toEqual([{ supersetGroup: 1, intervals: { work: 60, rest: 0, rounds: 5 } }]);

  await page.request.post("/api/v1/workouts", { data: { templateId: id } });
  await page.clock.install();
  await page.goto("/fitness/workout");
  await page.getByRole("button", { name: "Superset intervals 1:00 on × 5" }).click();
  await page.getByRole("button", { name: "Start intervals" }).click();
  await expect(page.getByText("0 of 20 sets done")).toBeVisible();
  await expect(page.getByText("Next: Uppercut · 10 reps")).toBeVisible();

  await page.clock.runFor(6_000);
  await expect(page.getByText("Uppercut · 10 reps", { exact: true })).toBeVisible();
  await expect(page.getByText("Round 1 of 5 · Next: Push-Up")).toBeVisible();
  // Ticking the set early does not make the minute tick another.
  await page.getByRole("button", { name: "Set 1 done" }).first().click();
  await page.clock.runFor(60_000);
  await expect(page.getByText("Push-Up · 10 reps", { exact: true })).toBeVisible();
  await expect(page.getByText("1 of 20 sets done")).toBeVisible();

  // Closed for a while, it catches up. Sets with no reps are left, and marked.
  await page.clock.fastForward(180_000);
  await expect(page.getByText("Round 2 of 5 · Next: Push-Up")).toBeVisible();
  await expect(page.getByText("3 of 20 sets done")).toBeVisible();
  await expect(page.getByText("Fill in the highlighted fields.")).toBeVisible();

  await page.clock.fastForward(16 * 60_000);
  await expect(page.getByText("5 rounds of 4 exercises logged")).toBeVisible();
  await page.getByRole("alertdialog").click();
  await expect(page.getByText("15 of 20 sets done")).toBeVisible();
});
