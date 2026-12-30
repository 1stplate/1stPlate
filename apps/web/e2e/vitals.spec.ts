import { expect, test } from "@playwright/test";
import { signUp } from "./sign-up";

test.beforeEach(({ context, baseURL }) => signUp(context, baseURL!));

test("log last night's sleep and see its score", async ({ page }) => {
  await page.goto("/readiness/sleep");
  await page.getByLabel("Went to bed").fill("00:05");
  await page.getByLabel("Got up").fill("00:06");
  await page.getByLabel("How it felt").selectOption("Good");
  await page.getByRole("button", { name: "Log last night" }).click();
  await expect(page.getByRole("img", { name: /out of 100/ })).toBeVisible();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("button", { name: "Log last night" })).toBeVisible();
});

test("log a waist measurement and open its history", async ({ page }) => {
  await page.goto("/readiness/body");
  await page.getByRole("button", { name: "Log", exact: true }).click();
  await page.getByLabel("Waist (cm)").fill("86.5");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("link", { name: /Waist/ }).click();
  await expect(page.getByRole("heading", { name: "Waist" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "86.5 cm" })).toBeVisible();
});

test("enter VO2 max from a fitness tracker", async ({ page }) => {
  await page.goto("/readiness/heart");
  await page.getByLabel("VO2 max (mL/kg/min)").fill("5");
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  await page.getByLabel("VO2 max (mL/kg/min)").fill("47.5");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("link", { name: /VO2 max.*47\.5/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enter a value" })).toBeVisible();
});

test("work out VO2 max from a 5K", async ({ page }) => {
  await page.goto("/readiness/heart");
  await page.getByRole("button", { name: "Work it out from a run" }).click();
  await page.getByLabel("Time").fill("19:57");
  await expect(page.getByText("About 49.8 mL/kg/min").or(page.getByText("About 49.9 mL/kg/min")).or(page.getByText("About 50 mL/kg/min"))).toBeVisible();
  await page.getByRole("button", { name: "Save as VO2 max" }).click();
  await expect(page.getByRole("link", { name: /VO2 max/ })).toBeVisible();
});

test("the health score says what to add, and links there", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("link", { name: /Health score/ }).click();
  await expect(page.getByText("Your score needs 3 of the parts below.")).toBeVisible();
  await page.getByRole("link", { name: /Log three nights of sleep/ }).click();
  await expect(page.getByRole("heading", { name: "Sleep" })).toBeVisible();
});

test("sleep sits with mood and stress, with a trend for the dates picked", async ({ page }) => {
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
  await page.request.patch("/api/v1/profile", { data: { timezone: "UTC" } });
  for (const [ago, wake] of [[1, "07:00"], [2, "06:00"], [3, "05:00"], [40, "04:00"]] as const) {
    const res = await page.request.put(`/api/v1/sleep/${day(ago)}`, { data: { bedAt: `${day(ago + 1)}T23:00:00Z`, wakeAt: `${day(ago)}T${wake}:00Z` } });
    expect(res.ok()).toBe(true);
  }
  await page.goto("/readiness");
  const sleep = page.getByRole("region", { name: "Check-ins" }).getByRole("region", { name: "Sleep" });
  // Today isn't logged, so its form shows.
  await expect(sleep.getByRole("button", { name: "Log last night" })).toBeVisible();
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(sleep.getByText(/Yesterday: \d+/)).toBeVisible();
  await expect(sleep.getByRole("group", { name: "Sleep: 3 logged in 30 days" })).toBeVisible();
  await expect(sleep.locator("[data-trend-line]")).toBeVisible();

  await page.getByLabel("Trend line").uncheck();
  await expect(sleep.locator("[data-trend-line]")).toHaveCount(0);
  await page.getByLabel("Chart range").selectOption("90 days");
  await expect(sleep.getByRole("group", { name: "Sleep: 4 logged in 90 days" })).toBeVisible();
  await page.getByLabel("Chart range").selectOption("Custom dates");
  await page.getByLabel("From", { exact: true }).fill(day(2));
  await page.getByLabel("To", { exact: true }).fill(day(1));
  await expect(sleep.getByRole("group", { name: "Sleep: 2 logged in 2 days" })).toBeVisible();

  // The choice is kept.
  await page.reload();
  await expect(page.getByLabel("Chart range")).toHaveValue("custom");
  await expect(page.getByLabel("Trend line")).not.toBeChecked();
});

test("Readiness groups everything but the check-ins under Health", async ({ page }) => {
  await page.goto("/readiness");
  const health = page.getByRole("region", { name: "Health", exact: true });
  await expect(health.getByRole("link")).toHaveText([/^Health score/, /^Weekly check-in/, /^Heart/, /^Body/, /^Blood work/]);
  await expect(health.getByRole("button", { name: "Add medication" })).toBeVisible();
  await health.getByRole("button", { name: "Health", exact: true }).click();
  await expect(health.getByRole("link")).toHaveCount(0);
  await page.reload();
  await expect(health.getByRole("button", { name: "Health", exact: true })).toHaveAttribute("aria-expanded", "false");
});
