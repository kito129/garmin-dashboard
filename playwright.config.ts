import { defineConfig, devices } from "@playwright/test";

// The stack is started outside Playwright, by compose locally and in CI. PLAYWRIGHT_BASE_URL points the same
// specs at another origin.
export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // open: "never" keeps a red run from starting a report server that never exits.
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3001",
    // Telemetry can filter smoke traffic out by this header.
    extraHTTPHeaders: { "X-Synthetic": "1" },
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
