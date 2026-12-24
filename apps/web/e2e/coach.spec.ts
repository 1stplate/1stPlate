import { expect, test } from "@playwright/test";
import { signUp } from "./sign-up";

test.beforeEach(async ({ context, baseURL }) => signUp(context, baseURL!));

test("turn on the coach, log a mood by chat, and undo it", async ({ page }) => {
  await page.goto("/coach");
  const turnOn = page.getByRole("button", { name: "Turn on the coach" });
  await turnOn.or(page.getByText("isn't set up on this server")).waitFor();
  test.skip(!(await turnOn.isVisible()), "the server has no AI key");

  await page.getByRole("button", { name: "Turn on the coach" }).click();
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(page).toHaveURL(/\/coach\/[0-9a-f-]+$/);

  // Hold back one of the refreshes after the reply, so the saved chat loads while the streamed one still shows.
  await page.route("**/api/v1/coach", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.getByRole("textbox", { name: "Message" }).fill("Feeling good, slept well");
  await page.getByRole("button", { name: "Send" }).click();

  const card = page.getByRole("list", { name: "Changes" }).getByRole("listitem");
  await expect(card).toContainText("Log mood: 2026-12-01");
  await expect(page.getByText("Logged it. Tap Undo if it's wrong.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Feeling good, slept well" })).toBeVisible();
  // The title means the saved chat has loaded. count() doesn't retry, so a brief double fails.
  expect(await card.count()).toBe(1);

  await card.getByRole("button", { name: "Undo" }).click();
  await expect(card).toContainText("Undone");

  // The chat is listed on the Coach page.
  await page.getByRole("link", { name: "← Coach" }).click();
  await expect(page.getByRole("link", { name: /Feeling good, slept well/ })).toBeVisible();
});

test("use your own AI key", async ({ page }) => {
  await page.goto("/profile");
  await page.getByRole("link", { name: /Your AI key/ }).click();
  await page.getByRole("textbox", { name: "API key" }).or(page.getByLabel("API key")).fill("sk-ant-e2e-own-key-4321");
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(page.getByText("…4321")).toBeVisible();
  await expect(page.getByText("1stPlate's defaults")).toBeVisible();

  await page.goto("/coach");
  await expect(page.getByText("sent to Anthropic")).toBeVisible();
  await page.getByRole("button", { name: "Turn on the coach" }).click();
  await expect(page.getByRole("link", { name: "On your own AI key" })).toBeVisible();

  await page.getByRole("link", { name: "On your own AI key" }).click();
  await page.getByRole("button", { name: "Remove key" }).click();
  await page.getByRole("button", { name: "Tap again to remove" }).click();
  await expect(page.getByRole("button", { name: "Save key" })).toBeVisible();
});
