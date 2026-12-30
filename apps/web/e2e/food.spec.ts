import { expect, test } from "@playwright/test";
import { signUp } from "./sign-up";

test.beforeEach(async ({ context, baseURL }) => signUp(context, baseURL!));

test("log a food and see it counted", async ({ page }) => {
  await page.goto("/nutrition");
  const diary = page.getByRole("region", { name: "Food" });
  await expect(diary).toContainText(/Today\s*0\s*kcal/);

  await diary.getByRole("button", { name: "Add" }).first().click();
  await diary.getByRole("searchbox", { name: "Search foods" }).fill("banana");
  await diary.getByRole("button", { name: /^Banana, raw/ }).click();
  await diary.getByRole("combobox", { name: "Serving" }).selectOption({ label: "1 banana (126 g)" });
  await diary.getByRole("button", { name: "Add", exact: true }).first().click();

  await expect(diary.getByText("Banana, raw")).toBeVisible();
  // 218 kcal per 225 g cup, so a 126 g banana is 122 kcal, and so is the day.
  await expect(diary).toContainText(/Today\s*122\s*kcal/);
});

test("find a recipe, cook it from a checklist and log it", async ({ page }) => {
  const post = async (path: string, data: object) => (await page.request.post(`/api/v1${path}`, { data })).json();
  const oats = await post("/foods", { name: "My oats", energyKcal: 380, proteinKg: 0.013, carbsKg: 0.06, fatKg: 0.007 });
  const ingredients = [{ foodId: oats.id, massKg: 0.1 }];
  await post("/recipes", { name: "Overnight oats", servings: 2, ingredients });
  await post("/recipes", { name: "Granola", servings: 4, ingredients });

  await page.goto("/nutrition");
  await page.getByRole("navigation", { name: "Nutrition" }).getByRole("link", { name: "Recipes" }).click();
  await page.getByRole("searchbox", { name: "Search recipes" }).fill("oats");
  await expect(page.getByRole("link", { name: /Granola/ })).toHaveCount(0);
  await page.getByRole("link", { name: /Overnight oats/ }).click();
  // Opens to read, not to edit.
  await expect(page.getByRole("region", { name: "Ingredients" })).toContainText("100 g");
  await expect(page.getByLabel(/^Steps/)).toHaveCount(0);
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel(/^Steps \(/).fill("1. Soak the oats\n2. Top with berries");
  await page.getByRole("button", { name: "Save recipe" }).click();
  await expect(page.getByRole("region", { name: "Steps" })).toContainText("Top with berries");
  await page.getByRole("link", { name: "Start cooking" }).click();

  // Twice the servings, twice the oats.
  await expect(page.getByRole("region", { name: "Ingredients" })).toContainText("100 g");
  await page.getByRole("button", { name: "One serving more" }).click();
  await page.getByRole("button", { name: "One serving more" }).click();
  await expect(page.getByRole("region", { name: "Ingredients" })).toContainText("200 g");
  await page.getByRole("checkbox", { name: /My oats/ }).check();
  await page.getByRole("checkbox", { name: /Soak the oats/ }).check();

  // Still there after closing the app.
  await page.reload();
  await expect(page.getByText("4 servings")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Soak the oats/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /Top with berries/ })).not.toBeChecked();

  await page.getByRole("button", { name: "Log and finish" }).click();
  // One of the recipe's two servings: 50 g of oats.
  await expect(page.getByRole("region", { name: "Food" })).toContainText(/Today\s*190\s*kcal/);
});
