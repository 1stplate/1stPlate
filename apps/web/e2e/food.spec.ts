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
