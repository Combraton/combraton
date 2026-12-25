// oxlint-disable effecttsgo/node-builtin-import -- Click tests, with no Effect runtime.
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import { expect, type Page } from "playwright/test";

import { journey } from "../journey.ts";
import { card, letAgentDraw, panel, press, runFirst, see } from "../on-screen.ts";
import { buildOwl, buildWrongBird, draw } from "../plays.ts";

// The agent works until the journey has put this file into the home folder.
const untilTold = { do: "run", command: 'until [ -e "$HOME/go" ]; do sleep 0.1; done' } as const;

const changed = (page: Page) => page.getByRole("region", { name: "What changed" });

journey(
  "what follows a click, from Run to another plan",
  { drawing: [draw("claude")], "Add the bird": [[untilTold, ...buildWrongBird], buildOwl] },
  async ({ page, folder }) => {
    // The app's small messages are off until the person wants them.
    await press(page, "Settings");
    await page.getByRole("switch", { name: "In-app notifications" }).click();
    await page.goBack();
    await letAgentDraw(page);
    await card(page, "Add the bird.").click();
    const step = page.getByRole("complementary");
    await expect(step).toBeVisible();
    await runFirst(page);
    await expect(step).toBeHidden();

    await card(page, "Add the bird. Claude Code. Working.").click();
    await expect(panel(page, "Add the bird")).toBeVisible();
    await page.getByRole("button", { name: "Drawing", exact: true }).focus();
    await page.keyboard.press("Escape");
    await expect(step).toBeHidden();
    await expect(card(page, "Add the bird.")).toBeFocused();

    await press(page, "Memory");
    await expect(page.getByRole("heading", { name: "What this project knows" })).toBeVisible();
    await NodeFSP.writeFile(NodePath.join(folder, "..", "go"), "");
    await see(page, "“Add the owl” finished. The receipt is ready.");
    await press(page, "See the receipt");
    await expect(page.getByRole("heading", { name: "Receipt", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    await see(changed(page), "1 test passed");
    await see(changed(page), /^Failed/);
    await changed(page)
      .getByRole("button", { name: /^Added the owl to the list/ })
      .click();
    await see(panel(page, "Add the bird"), "birds.mjs");
    await page.keyboard.press("Escape");
    await expect(card(page, "Add the bird. Claude Code. Finished.")).toBeFocused();

    await press(page, "All steps");
    await press(page, "Try another plan");
    const question = page.getByRole("dialog", { name: "Redo this step" });
    await expect(question.getByLabel("What should be different this time?")).toBeFocused();
    await page.keyboard.type("Put the owl first.");
    await press(question, "Redo this step");
    await expect(card(page, "New path. Add the bird. Claude Code.")).toBeVisible();
    await expect(page).toHaveURL(/paths=both/);
  },
);
