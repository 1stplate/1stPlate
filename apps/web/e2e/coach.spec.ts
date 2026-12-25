import { expect, test } from "@playwright/test";
import { signUp } from "./sign-up";

test.beforeEach(async ({ context, baseURL }) => signUp(context, baseURL!));

test("turn on the coach, log a mood by chat, and undo it", async ({ page }) => {
  await page.goto("/coach");
  await page.getByRole("heading", { name: "OpenRouter" }).waitFor();
  const turnOn = page.getByRole("button", { name: "Turn on the coach" });
  test.skip(!(await turnOn.isVisible()), "the server has no AI key");

  // Turning it on opens a first chat.
  await turnOn.click();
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

test("sign in with OpenRouter, chat, and change the model", async ({ page }) => {
  // OpenRouter's own page: the person approves and is sent straight back.
  let back = "";
  await page.route("https://openrouter.ai/auth?**", async (route) => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    back = `${query.get("callback_url")}?code=e2e-code&state=${query.get("state")}`;
    await route.fulfill({ status: 302, headers: { location: back } });
  });
  await page.goto("/coach");
  await page.getByRole("button", { name: "Sign in with OpenRouter" }).click();
  await expect(page).toHaveURL(/\/coach\/[0-9a-f]{8}-[0-9a-f-]+$/);

  await page.getByRole("textbox", { name: "Message" }).fill("Hello");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Hello from OpenRouter.")).toBeVisible();

  await page.getByRole("link", { name: "← Coach" }).click();
  await page.getByRole("link", { name: "On OpenRouter" }).click();
  await expect(page.getByText("…8642")).toBeVisible();
  const model = page.getByLabel("Model");
  await expect(model).toHaveValue("~anthropic/claude-sonnet-latest");
  await model.selectOption("GPT");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(model).toHaveValue("openai/gpt");

  // The same link again is no use to anyone.
  await page.goto(back);
  await expect(page.getByText("OpenRouter wasn't connected.")).toBeVisible();
});

test("use your own AI key", async ({ page }) => {
  await page.goto("/profile");
  await page.getByRole("link", { name: /Your AI/ }).click();
  await page.getByText("Advanced: use an API key").click();
  await page.getByLabel("API key", { exact: true }).fill("sk-ant-e2e-own-key-4321");
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(page).toHaveURL(/\/coach\/[0-9a-f]{8}-[0-9a-f-]+$/);

  await page.goto("/coach");
  await page.getByRole("link", { name: "On Anthropic" }).click();
  await expect(page.getByText("…4321")).toBeVisible();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("button", { name: "Tap again to remove" }).click();
  await expect(page.getByRole("button", { name: "Sign in with OpenRouter" })).toBeVisible();
});
