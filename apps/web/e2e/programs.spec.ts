import { expect, test } from "@playwright/test";
import { signUp } from "./sign-up";

test.beforeEach(({ context, baseURL }) => signUp(context, baseURL!));

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

test("add an event and train for it with a built-in program", async ({ page }) => {
  await page.goto("/fitness/programs");
  await page.getByRole("button", { name: "Add event" }).click();
  await page.getByRole("textbox", { name: "Event" }).fill("Harvest 5K");
  await page.getByLabel("Date").fill(day(70));
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Edit Harvest 5K" })).toContainText("10 weeks to go");
  await page.getByRole("button", { name: /^5K/ }).click();
  await page.getByRole("button", { name: "Use this program" }).click();
  await expect(page.getByRole("heading", { name: "Harvest 5K" })).toBeVisible();
  await expect(page.getByText("Easy run and strides")).toBeVisible();
});

test("build a program, start its session from the dashboard and finish it", async ({ page }) => {
  await page.goto("/fitness/programs/new");
  await page.getByLabel("Name", { exact: true }).fill("My block");
  await page.getByLabel("Weeks", { exact: true }).fill("2");
  await page.getByRole("button", { name: "Add session" }).click();
  await page.getByLabel("Session name").fill("Push-ups");
  // Today, so it shows on the dashboard.
  await page.getByLabel("Day").selectOption(String((new Date().getDay() + 6) % 7));
  await page.getByRole("button", { name: "Add exercise" }).click();
  await page.getByPlaceholder(/search/i).fill("Push-Up");
  await page.getByRole("button", { name: /^Push-Up/ }).first().click();
  await page.getByRole("button", { name: "Copy to week 2" }).click();
  await expect(page.getByRole("heading", { name: "Week 2 of 2" })).toBeVisible();
  await page.getByRole("button", { name: "Save program" }).click();
  await expect(page.getByRole("heading", { name: "My block" })).toBeVisible();

  await page.getByRole("button", { name: "Dates" }).click();
  const today = await page.evaluate(() => new Date().toLocaleDateString("en-CA"));
  await page.getByLabel("Week 1 starts").fill(today);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Week 1 of 2 · 0 of 2 done")).toBeVisible();

  await page.goto("/dashboard");
  await page.getByRole("region", { name: "My block" }).getByRole("button", { name: "Start" }).click();
  await expect(page).toHaveURL(/\/fitness\/workout/);
  // Do one set through the API, then finish: the session is ticked off.
  const workout = await (await page.request.get("/api/v1/workouts/current")).json();
  workout.exercises[0].sets[0] = { ...workout.exercises[0].sets[0], reps: 10, completedAt: new Date().toISOString() };
  await page.request.put(`/api/v1/workouts/${workout.id}`, { data: { name: workout.name, exercises: workout.exercises } });
  await page.request.post(`/api/v1/workouts/${workout.id}/finish`, { data: {} });
  await page.goto("/dashboard");
  await expect(page.getByRole("region", { name: "My block" }).getByRole("checkbox", { name: "Push-ups done" })).toBeChecked();
});
