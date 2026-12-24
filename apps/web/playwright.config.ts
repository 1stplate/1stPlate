import { defineConfig, devices } from "@playwright/test";

/** Browser tests. They run against a live server: API_URL, or http://localhost:3000. */
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/anthropic-stub.ts",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: process.env.API_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
});
