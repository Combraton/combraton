// oxlint-disable effecttsgo/node-builtin-import -- Click tests, with no Effect runtime.
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import { expect, type Page } from "playwright/test";

import { journey } from "../journey.ts";
import { card, GOAL, letAgentDraw, panel, press, runFirst, see } from "../on-screen.ts";
import { buildOwl, buildWrongBird, draw } from "../plays.ts";

// The agent works until the journey has put this file into the home folder.
const untilTold = { do: "run", command: 'until [ -e "$HOME/go" ]; do sleep 0.1; done' } as const;

const tell = (folder: string) => NodeFSP.writeFile(NodePath.join(folder, "..", "go"), "");

// The app's small messages are off until the person wants them.
async function wantMessages(page: Page): Promise<void> {
  await press(page, "Settings");
  await page.getByRole("switch", { name: "In-app notifications" }).click();
  await page.goBack();
}

const changed = (page: Page) => page.getByRole("region", { name: "What changed" });

journey(
  "what follows a click, from Run to another plan",
  { drawing: [draw("claude")], "Add the bird": [[untilTold, ...buildWrongBird], buildOwl] },
  async ({ page, folder }) => {
    await wantMessages(page);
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
    await tell(folder);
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

journey(
  "a drawing that is there says so to a person on another page, and only there",
  { drawing: [[untilTold, ...draw("claude")]] },
  async ({ page, folder }) => {
    await wantMessages(page);
    await press(page, "Workflow");
    await page.getByRole("textbox").fill(GOAL);
    await press(page, "Draw the workflow");
    await see(page, "Claude Code is drawing");
    await press(page, "Memory");
    await expect(page.getByRole("heading", { name: "What this project knows" })).toBeVisible();
    await tell(folder);
    const message = page.getByText("“Add the owl” is drawn. Look at it, then run it.");
    await expect(message).toBeVisible();
    await expect(page.getByText("Thread completed")).toBeHidden();
    await page
      .getByRole("navigation", { name: "Threads" })
      .getByRole("button", { name: /^Add the owl/ })
      .click();
    await see(page, "Not started. Nothing runs until you press Run.");
    await expect(message).toBeHidden();
  },
);
