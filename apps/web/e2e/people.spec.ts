import { expect, test } from "@playwright/test";
import { signUp } from "./sign-up";

test.beforeEach(({ context, baseURL }) => signUp(context, baseURL!));

test("a new person signs up from a coach's invite, and gets a program", async ({ page, browser, baseURL }) => {
  await page.request.post("/api/v1/programs", { data: { name: "Coach block", weeks: 1, sessions: [{ week: 0, weekday: 0, name: "Easy day" }] } });
  await page.goto("/coach");
  await page.getByRole("navigation", { name: "Coach" }).getByRole("link", { name: "People" }).click();
  await page.getByRole("button", { name: "Invite" }).click();
  await page.getByLabel("Someone I coach").check();
  await page.getByRole("button", { name: "Make link" }).click();
  const link = await page.getByRole("textbox", { name: "Invite link" }).inputValue();

  const theirs = await browser.newContext({ baseURL, extraHTTPHeaders: { "x-forwarded-for": `10.9.${Date.now() % 250}.7` } });
  const them = await theirs.newPage();
  await them.goto(link);
  await expect(them.getByRole("heading", { name: /wants to coach you/ })).toBeVisible();
  await them.getByRole("link", { name: "Create account" }).click();
  await them.getByLabel("Name").fill("Robin Client");
  await them.getByLabel("Email").fill(`e2e-${crypto.randomUUID()}@example.com`);
  await them.getByLabel("Password", { exact: true }).fill("correct-horse-9");
  await them.getByLabel(/confirm/i).fill("correct-horse-9");
  await them.getByRole("button", { name: /create account|sign up/i }).click();
  // Back at the invite after signing up. Training is on, the rest is off.
  await expect(them.getByLabel(/^Training/)).toBeChecked();
  await expect(them.getByLabel(/^Sleep/)).not.toBeChecked();
  await them.getByLabel(/^Sleep/).check();
  await expect(them.getByLabel(/^Let their AI read this/)).not.toBeChecked();
  await them.getByLabel(/^Let their AI read this/).check();
  await them.getByRole("button", { name: "Accept" }).click();
  await expect(them.getByText("Your coach", { exact: true })).toBeVisible();

  await page.goto("/coach/people");
  await page.getByRole("link", { name: /Robin Client/ }).click();
  await expect(page.getByRole("region", { name: "Sleep" })).toBeVisible();
  await expect(page.getByText(/Not shared with you: weight and body, food/)).toBeVisible();

  // Ask the AI about them, when the server has one.
  if ((await (await page.request.get("/api/v1/coach")).json()).available) {
    await page.request.put("/api/v1/coach", { data: { enabled: true } });
    await page.reload();
    await page.getByRole("button", { name: "Ask AI about Robin Client" }).click();
    await expect(page.getByRole("button", { name: "How is Robin Client doing this week?" })).toBeVisible();

    // It drafts a program. Robin sees it only once it's assigned.
    await page.getByRole("button", { name: "Draft a 4-week program for Robin Client" }).click();
    await expect(page.getByText("It's ready for you to review.")).toBeVisible();
    await page.getByRole("link", { name: "Review" }).click();
    await expect(page.getByRole("heading", { name: "Strength base" })).toBeVisible();
    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Robin's base");
    await page.getByRole("button", { name: "Save program" }).click();
    await expect(page.getByRole("heading", { name: "Robin's base" })).toBeVisible();
    await them.goto("/fitness/programs");
    await expect(them.getByRole("heading", { name: "Programs" }).first()).toBeVisible();
    await expect(them.getByText("Robin's base")).toHaveCount(0);
    await page.getByRole("button", { name: "Assign to Robin Client" }).click();
    await expect(page.getByRole("link", { name: /Robin's base/ })).toBeVisible();
    await them.reload();
    await expect(them.getByText("Robin's base").first()).toBeVisible();
    await page.goto("/coach/people");
    await page.getByRole("link", { name: /Robin Client/ }).click();
  }
  await page.getByRole("combobox", { name: /^Program/ }).selectOption({ label: "Coach block" });
  await page.getByRole("button", { name: "Assign program" }).click();
  await page.getByRole("link", { name: /Coach block/ }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Robin's block");
  await page.getByRole("button", { name: "Save program" }).click();
  await expect(page.getByRole("heading", { name: "Robin's block" })).toBeVisible();

  await them.goto("/fitness/programs");
  await them.getByRole("link", { name: /Robin's block/ }).click();
  await expect(them.getByText("Easy day")).toBeVisible();

  // The old address still works.
  await them.goto("/profile/people");
  await expect(them).toHaveURL(/\/coach\/people$/);
  await them.getByRole("region", { name: "Coaches" }).getByRole("link").click();
  await them.getByRole("button", { name: "Remove coach" }).click();
  await them.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(them.getByText(/Nobody sees anything until you connect/)).toBeVisible();
  await page.reload();
  await page.goto("/coach/people");
  await expect(page.getByRole("link", { name: /Robin Client/ })).toHaveCount(0);
  await theirs.close();
});
