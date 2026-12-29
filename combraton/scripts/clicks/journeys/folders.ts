import { expect, type Page } from "playwright/test";

import { journey } from "../journey.ts";
import { card, letAgentDraw, openChats, panel, press, runFirst, see } from "../on-screen.ts";
import { buildOwl, draw } from "../plays.ts";
import { git } from "../project.ts";

const lost = "Not in your folder yet. Its changes would be gone.";
const off = "Finished. You removed its folder, so it cannot be merged any more.";

const openOldFolders = async (page: Page) => {
  await openChats(page);
  await press(page, "Settings");
  await page.getByRole("button", { name: "Maintenance", exact: true }).click();
  await press(page, "Show old folders");
};

journey(
  "the folder of an old run is removed, and the work can still be read",
  { drawing: [draw("claude")], "Add the bird": [buildOwl] },
  async ({ page, folder, cutOff, startAgain }) => {
    await letAgentDraw(page);
    await runFirst(page);
    await see(page, "Finished. Not in your folder yet.");
    const work = page.url();

    await openOldFolders(page);
    await see(page, lost);
    const tick = page.getByRole("checkbox", { name: /^Add the owl/ });
    await expect(tick).not.toBeChecked();
    await expect(page.getByRole("button", { name: "Remove folders" })).toBeDisabled();
    await tick.check();
    await press(page, "Remove 1 folder");
    const question = page.getByRole("dialog", { name: "Remove 1 folder?" });
    await see(question, "Changes that would be gone for good");
    await see(question, lost);
    await press(question, "Remove 1 folder");
    await see(page, "Removed 1 folder.");
    await see(page, "No old run has a folder left.");
    expect(git(folder, "status", "--porcelain")).toBe("");

    await cutOff();
    await startAgain();
    await page.goto(work);
    await see(page, off);
    await expect(page.getByRole("button", { name: "Merge into your folder" })).toBeHidden();
    await card(page, "Add the bird. Claude Code. Its check passed.").click();
    const step = panel(page, "Add the bird");
    await see(step, "The owl is in the list now.");
    await see(
      step,
      "You removed the folder that Claude Code worked in, so this chat cannot go on.",
    );
    await expect(step.getByRole("textbox")).toBeHidden();
    await expect(step.getByRole("button", { name: "Redo this step" })).toBeDisabled();
    await step.getByText("Changes", { exact: true }).click();
    await see(step, "birds.mjs");
    await press(page, "See the receipt");
    await expect(page.getByRole("button", { name: "Merge into your folder" })).toBeDisabled();
    await see(page, "1 test passed.");
    await page.goto(work);
    await card(page, "Add the bird. Claude Code. Its check passed.").click();
    await press(panel(page, "Add the bird"), "Open full chat");
    await see(page, "You removed the folder that this chat worked in, so it cannot go on.");
    await see(page, "The owl is in the list now.");
    await expect(page.getByRole("textbox")).toBeHidden();
  },
);
