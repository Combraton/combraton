import { expect } from "e2e";

import { test, WEB } from "./combraton.ts";

test(
  "A seeded thread opens by its link and shows its history",
  WEB,
  async ({ combraton, app, screen }) => {
    const project = await combraton.project("demo");
    const thread = await combraton.thread({
      project,
      title: "Earlier work",
      messages: ["first", "second"],
    });
    await combraton.open(thread);

    await expect(screen.getByText("second fixture turn complete", { exact: false })).toBeVisible();
    await app.screenshot("thread");
  },
);
