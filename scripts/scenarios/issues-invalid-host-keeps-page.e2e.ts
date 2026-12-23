import { expect } from "e2e";

import { test, WEB } from "./combraton.ts";

test(
  "An invalid host filter keeps the Issues page open",
  WEB,
  async ({ combraton, app, browser }) => {
    await combraton.project("demo");
    await combraton.open("/issues?host=true");

    await app.screenshot("issues-invalid-host");
    await expect(browser.locator("h1")).toHaveText("Issues");
  },
);
