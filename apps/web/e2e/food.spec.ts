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

test("look up a food, add your own, change it and log it", async ({ page }) => {
  await page.goto("/nutrition");
  await page.getByRole("navigation", { name: "Nutrition" }).getByRole("link", { name: "Foods" }).click();
  await page.getByRole("searchbox", { name: "Search foods" }).fill("banana");
  await page.getByRole("link", { name: /^Banana, raw/ }).click();
  const facts = page.getByRole("region", { name: "Nutrition facts" });
  await expect(facts).toContainText("1 cup, mashed (225 g)");
  await expect(facts).toContainText("218");
  // Built in, so it can't be changed, only copied.
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await page.getByRole("button", { name: "Make my own copy" }).click();
  await page.getByLabel("Name").fill("My banana");
  await page.getByLabel("Calories").fill("205");
  await page.getByRole("button", { name: "Save food" }).click();
  await expect(page.getByRole("heading", { name: "My banana" })).toBeVisible();
  await expect(page.getByRole("row", { name: /Calories/ })).toContainText("205");
  await expect(page.getByText(/Other servings: .*1 banana/).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit" })).toBeVisible();

  await page.goto("/nutrition/foods");
  await page.getByRole("button", { name: "New food" }).click();
  await page.getByLabel("Name").fill("Protein bar");
  await page.getByLabel("Serving size (g or ml)").fill("50");
  await page.getByLabel("Calories").fill("200");
  await page.getByRole("button", { name: "Save food" }).click();
  await expect(page.getByRole("heading", { name: "Protein bar" })).toBeVisible();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Calories").fill("210");
  await page.getByRole("button", { name: "Save food" }).click();
  await expect(page.getByRole("row", { name: /Calories/ })).toContainText("210");
  await page.getByRole("button", { name: "Log", exact: true }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Added to today.")).toBeVisible();

  await page.getByRole("link", { name: "← Foods" }).click();
  await page.getByRole("button", { name: "My foods" }).click();
  await page.getByRole("region", { name: "My foods" }).getByRole("link", { name: /Protein bar/ }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Delete food" }).click();
  await page.getByRole("button", { name: "Delete for good?" }).click();
  const mine = page.getByRole("region", { name: "My foods" });
  await expect(mine.getByRole("link", { name: /My banana/ })).toBeVisible();
  await expect(mine.getByRole("link", { name: /Protein bar/ })).toHaveCount(0);
});
