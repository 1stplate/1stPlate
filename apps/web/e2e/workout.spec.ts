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
