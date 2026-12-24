// How the journeys run: side by side, never repeated, with everything kept that explains a red one.
import { defineConfig } from "playwright/test";

/** The one set of settings, for this computer and for GitHub. */
export default defineConfig({
  testDir: ".",
  testMatch: "journeys/*.ts",
  outputDir: "results",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // A journey that fails now and then has found a fault. Trying it again would hide it.
  retries: 0,
  // When the app is broken as a whole, three pictures say as much as twelve.
  maxFailures: 3,
  workers: 4,
  timeout: 180_000,
  expect: { timeout: 60_000 },
  reporter: "list",
  use: {
    actionTimeout: 60_000,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    // On macOS the browser's own graphics process can stop answering, and then no picture is taken.
    launchOptions: { args: ["--in-process-gpu"] },
  },
});
