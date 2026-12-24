import { expect } from "e2e";

import { test, WEB } from "./combraton.ts";

test(
  "Quoted search finds messages with a decomposed accent inside a word",
  WEB,
  async ({ combraton, app, browser, screen }) => {
    const project = await combraton.project("demo");
    await combraton.open("/");
    await screen.getByRole("button", "New thread in demo", { exact: true }).first().waitFor();
    for (const [title, message] of [
      ["First notes", "résumé draft"],
      ["Second notes", "re\u0301sume\u0301 draft"],
    ] as const) {
      const thread = await combraton.thread({ project, title, messages: ["Start"] });
      await combraton.open(thread);
      await screen.getByText("first fixture turn complete").waitFor();
      const composer = screen.getByRole("textbox");
      await composer.fill(message);
      await composer.press("Enter");
      await screen.getByText("second fixture turn complete").waitFor();
    }

    await browser.keyboard.press("Control+k");
    const palette = screen.getByRole("dialog", "Command palette");
    await palette.getByRole("combobox").fill('"resume draft"');
    await palette.getByText("First notes", { exact: true }).waitFor();

    await app.screenshot("quoted-message-results");
    await expect(palette.getByText("Second notes", { exact: true })).toBeVisible();
  },
);
