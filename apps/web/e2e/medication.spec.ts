import { expect, test } from "@playwright/test";
import { signUp } from "./sign-up";

test.beforeEach(async ({ context, baseURL }) => signUp(context, baseURL!));

test("add a medication on Readiness and take it", async ({ page }) => {
  await page.goto("/readiness");
  await page.getByRole("button", { name: "Add medication" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Ibuprofen");
  await page.getByRole("textbox", { name: "Dose" }).fill("200");
  await page.getByRole("combobox", { name: "Unit" }).fill("mg");
  await page.getByRole("button", { name: "Add", exact: true }).click();

  await expect(page.getByText("Ibuprofen")).toBeVisible();
  await expect(page.getByText("200 mg")).toBeVisible();
  await page.getByRole("button", { name: "Take" }).click();
  await expect(page.getByRole("button", { name: /^Remove the Ibuprofen taken at/ })).toBeVisible();

  // It's a medication, so it stays off the Nutrition page's supplements.
  await page.goto("/nutrition");
  await expect(page.getByText("No supplements yet.", { exact: false })).toBeVisible();
  await expect(page.getByText("Ibuprofen")).toHaveCount(0);
});
