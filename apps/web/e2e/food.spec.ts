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
  await expect(page.getByRole("textbox", { name: /^Step/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Edit" }).click();
  // A pasted list becomes one step per line, and Enter starts the next.
  const step = (n: number) => page.getByRole("textbox", { name: `Step ${n}`, exact: true });
  await step(1).fill("1. Top with berries\n2. Soak the oats\n\n3. Stir");
  await expect(step(1)).toHaveValue("Top with berries");
  await expect(step(3)).toBeFocused();
  await step(3).press("Enter");
  await expect(step(4)).toBeFocused();
  await page.keyboard.type("Serve cold");
  // Backspace at the start joins a step to the one above.
  await step(4).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 0));
  await step(4).press("Backspace");
  await expect(step(3)).toHaveValue("Stir Serve cold");
  await page.getByRole("button", { name: "Remove step 3" }).click();
  await expect(step(3)).toHaveCount(0);
  // Drag the first below the second.
  const grip = page.getByRole("button", { name: /^Move step 1/ });
  await grip.scrollIntoViewIfNeeded();
  const box = (await grip.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 10);
  await page.mouse.move(x, y + 60, { steps: 5 });
  await page.mouse.up();
  await expect(step(1)).toHaveValue("Soak the oats");
  // And with the keyboard, there and back.
  await grip.press("ArrowDown");
  await expect(step(2)).toHaveValue("Soak the oats");
  await page.getByRole("button", { name: /^Move step 2/ }).press("ArrowUp");
  await expect(step(1)).toHaveValue("Soak the oats");
  await page.getByLabel(/^Source/).fill("https://www.example.com/oats");
  await page.getByLabel(/^Freezer rating/).selectOption("4");
  // Collapsing the steps keeps them.
  const stepsHeader = page.getByRole("button", { name: /^Steps/ });
  await stepsHeader.click();
  await expect(step(1)).toHaveCount(0);
  await stepsHeader.click();
  await expect(step(1)).toHaveValue("Soak the oats");
  // A blank step isn't saved.
  await page.getByRole("button", { name: "Add step" }).click();
  await page.getByRole("button", { name: "Save recipe" }).click();
  await expect(page.getByRole("region", { name: "Steps" })).toContainText("Top with berries");
  await expect(page.getByRole("region", { name: "Steps" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByText("Freezes well (4/5)")).toBeVisible();
  // They stay collapsed after a reload.
  await stepsHeader.click();
  await page.reload();
  await expect(stepsHeader).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText("Top with berries")).toHaveCount(0);
  await stepsHeader.click();
  await expect(page.getByRole("link", { name: "example.com" })).toHaveAttribute("href", "https://www.example.com/oats");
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

test("put recipes in your own order", async ({ page }) => {
  const post = async (path: string, data: object) => (await page.request.post(`/api/v1${path}`, { data })).json();
  const oats = await post("/foods", { name: "My oats", energyKcal: 380, proteinKg: 0, carbsKg: 0, fatKg: 0 });
  for (const name of ["Apple pie", "Bread", "Curry"]) await post("/recipes", { name, servings: 1, ingredients: [{ foodId: oats.id, massKg: 0.1 }] });

  await page.goto("/nutrition/recipes");
  const rows = page.getByRole("list", { name: "Recipes" }).getByRole("listitem");
  await expect(rows).toContainText(["Apple pie", "Bread", "Curry"]);
  const grip = page.getByRole("button", { name: /^Move Apple pie/ });
  const box = (await grip.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 10);
  const save = () => page.waitForResponse((r) => r.url().endsWith("/recipes/order") && r.ok());
  const dropped = save();
  await page.mouse.move(x, y + 2.4 * box.height, { steps: 5 });
  await page.mouse.up();
  await expect(rows).toContainText(["Bread", "Curry", "Apple pie"]);
  await dropped;
  const saved = save();
  await page.getByRole("button", { name: /^Move Curry/ }).press("ArrowUp");
  await saved;
  await expect(page.getByRole("button", { name: /^Move Curry/ })).toBeFocused();
  await expect(rows).toContainText(["Curry", "Bread", "Apple pie"]);
  await page.reload();
  await expect(rows).toContainText(["Curry", "Bread", "Apple pie"]);

  // Sorted another way it can't be dragged, and the choice is remembered.
  const sort = page.getByRole("combobox", { name: "Sort by" });
  await sort.selectOption("Name");
  await expect(rows).toContainText(["Apple pie", "Bread", "Curry"]);
  await expect(page.getByRole("button", { name: /^Move / })).toHaveCount(0);
  await page.reload();
  await expect(sort).toHaveValue("name");
  // Each row says what the list is sorted by, and only servings otherwise.
  await expect(rows.first()).toHaveText("Apple pieServings: 1");
  await sort.selectOption("Carbs");
  await expect(rows.first()).toHaveText("Apple pieServings: 1 · Carbs: 0 g");
  await sort.selectOption("Freezer");
  await expect(rows.first()).toHaveText("Apple pieServings: 1 · Freezer: Not rated");
  await sort.selectOption("Manual");
  await expect(rows).toContainText(["Curry", "Bread", "Apple pie"]);

  // Search results can't be moved.
  await page.getByRole("searchbox", { name: "Search recipes" }).fill("bread");
  await expect(rows).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Move / })).toHaveCount(0);
});

test("dropping a recipe doesn't scroll the page", async ({ page }) => {
  const post = async (path: string, data: object) => (await page.request.post(`/api/v1${path}`, { data })).json();
  const oats = await post("/foods", { name: "My oats", energyKcal: 380, proteinKg: 0, carbsKg: 0, fatKg: 0 });
  for (let i = 10; i < 30; i++) await post("/recipes", { name: `Recipe ${i}`, servings: 1, ingredients: [{ foodId: oats.id, massKg: 0.1 }] });

  await page.goto("/nutrition/recipes");
  const rows = page.getByRole("list", { name: "Recipes" }).getByRole("listitem");
  await expect(rows).toHaveCount(20);
  await page.evaluate(() => window.scrollTo(0, 40));
  const drag = async (name: string, by: number) => {
    const box = (await page.getByRole("button", { name: new RegExp(`^Move ${name}`) }).boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + Math.sign(by) * 10);
    await page.mouse.move(x, y + by, { steps: 5 });
    await page.mouse.up();
  };
  // Past the top of the list, then to a spot between two rows.
  await drag("Recipe 11", -100);
  await expect(rows.first()).toContainText("Recipe 11");
  expect(await page.evaluate(() => window.scrollY)).toBe(40);
  await drag("Recipe 11", 80);
  await expect(rows.nth(1)).toContainText("Recipe 11");
  expect(await page.evaluate(() => window.scrollY)).toBe(40);
});

test("food weights stay in grams with imperial units, and switch to ounces on their own", async ({ page }) => {
  await page.request.patch("/api/v1/profile", { data: { unitSystem: "imperial" } });
  const food = await (await page.request.post("/api/v1/foods", { data: { name: "My oats", energyKcal: 380, proteinKg: 0.013, carbsKg: 0.06, fatKg: 0.007 } })).json();
  await page.request.post("/api/v1/recipes", { data: { name: "Porridge", servings: 1, ingredients: [{ foodId: food.id, massKg: 0.1 }] } });
  const ingredients = page.getByRole("region", { name: "Ingredients" });
  const open = async () => {
    await page.goto("/nutrition/recipes");
    await page.getByRole("link", { name: /Porridge/ }).click();
  };
  await open();
  await expect(ingredients).toContainText("100 g");

  await page.goto("/profile");
  const units = page.locator("section").filter({ has: page.getByRole("heading", { name: "Units and time zone" }) }).last();
  await units.getByRole("button", { name: "Edit" }).click();
  await units.getByRole("combobox", { name: "Food weights" }).selectOption("oz");
  await units.getByRole("button", { name: "Save" }).click();
  await expect(units).toContainText("Ounces");
  await open();
  await expect(ingredients).toContainText("3.5 oz");
});
