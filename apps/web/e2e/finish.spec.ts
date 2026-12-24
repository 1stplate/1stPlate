import { expect, test } from "@playwright/test";
import { signUp } from "./sign-up";

test.beforeEach(async ({ context, baseURL }) => signUp(context, baseURL!));

test("pick the Glass finish and a background", async ({ page }) => {
  await page.goto("/profile");
  const backgrounds = page.getByRole("radiogroup", { name: "Glass background" });
  await page.getByRole("button", { name: /Raw Steel/ }).click();
  await expect(backgrounds).toBeHidden();
  await page.getByRole("radio", { name: /Glass/ }).click();

  await expect(backgrounds.getByRole("radio", { name: "Lake" })).toBeChecked();
  await backgrounds.getByRole("radio", { name: "Blossom" }).click();
  await expect(backgrounds.getByRole("radio", { name: "Blossom" })).toBeChecked();

  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-scene", "blossom");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "glass");
  await expect(html).toHaveAttribute("data-scene", "blossom");
  await expect(backgrounds.getByRole("radio", { name: "Blossom" })).toBeChecked();
});
