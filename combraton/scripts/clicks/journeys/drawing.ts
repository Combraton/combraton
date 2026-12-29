import { expect } from "playwright/test";

import { journey } from "../journey.ts";
import {
  card,
  drawFromTemplate,
  GOAL,
  letAgentDraw,
  newChat,
  openPlan,
  press,
  runFirst,
  see,
} from "../on-screen.ts";
import { approve, buildOwl, draw } from "../plays.ts";
import { PROOF } from "../project.ts";

journey(
  "a template, from its fields to the receipt",
  { "Build it": [buildOwl], "Review the change": [approve] },
  async ({ page }) => {
    await drawFromTemplate(page);
    for (const says of [
      "Build it. Claude Code.",
      "Review the change. Codex.",
      "Prove that it works.",
    ]) {
      await expect(card(page, says)).toBeVisible();
    }
    await runFirst(page);
    await see(page, "Waiting for your answer: Decide what happens.");
    await press(page, "Keep it");
    await see(page, "“Prove that it works” passed.");
    await press(page, "See the receipt");
    await expect(page.getByRole("heading", { name: "Receipt" })).toBeVisible();
    const proved = page.getByRole("region", { name: "Proved", exact: true });
    await see(proved, PROOF);
    await see(proved, "1 test passed.");
    const notProved = page.getByRole("region", { name: "Not proved", exact: true });
    await expect(notProved).toBeVisible();
    await expect(notProved).not.toContainText(PROOF);
    await see(page, "You chose “Keep it”.");
  },
);

journey(
  "an agent draws, and nothing runs before Run",
  { drawing: [draw("claude")], "Add the bird": [buildOwl] },
  async ({ page, asked }) => {
    await letAgentDraw(page);
    await expect(card(page, "Add the bird. Claude Code. Not started.")).toBeVisible();
    await expect(card(page, "Run the tests. Proof. Not started.")).toBeVisible();
    expect(asked()).toEqual(["drawing"]);
    await runFirst(page);
    await see(page, "Finished. Not in your folder yet.");
    await see(page, "“Run the tests” passed.");
    await press(page, "Merge into your folder");
    await press(page.getByRole("dialog"), "Merge into your folder");
    await see(page, "This work was merged into your folder.");
    expect(asked()).toEqual(["Add the bird", "drawing"]);
  },
);

journey(
  "a new goal for a draft, given up with its template and then sent",
  { drawing: [draw("claude"), draw("codex")] },
  async ({ page }) => {
    await letAgentDraw(page);
    const start = page.getByRole("region", { name: "New workflow" });
    const what = start.getByLabel("What should be built?");
    const template = start.getByText("Build, then review", { exact: true });
    await openPlan(page);
    await press(page, "Change the goal");
    await see(start, /^This takes the place of “/);
    await template.click();
    await expect(what).toHaveValue(GOAL);
    await press(start, "Cancel");
    await expect(card(page, "Add the bird. Claude Code.")).toBeVisible();

    // The next chat begins anew.
    await newChat(page);
    await press(page, "Workflow");
    await see(start, /^Write your goal below\./);
    await template.click();
    await expect(what).toHaveValue("");
    await press(start, "Cancel the template");

    await page.goBack();
    await openPlan(page);
    await press(page, "Change the goal");
    await page.getByRole("textbox").fill("Add the owl, and let Codex do it");
    await press(page, "Draw the workflow");
    await expect(card(page, "Add the bird. Codex.")).toBeVisible();
  },
);

journey(
  "a change by hand, back and again, and a change in words",
  {
    drawing: [draw("claude")],
    change: [draw("codex")],
  },
  async ({ page }) => {
    await letAgentDraw(page);
    await card(page, "Add the bird.").click();
    await page.getByRole("combobox", { name: "Agent", exact: true }).selectOption("Codex");
    await see(page, "Codex now builds instead of Claude Code. Saved.");
    await press(page, "Undo");
    await see(page, "Undone. Claude Code now builds instead of Codex. Saved.");
    await expect(card(page, "Add the bird. Claude Code.")).toBeVisible();
    await press(page, "Redo");
    await see(page, "Done again. Codex now builds instead of Claude Code. Saved.");
    await expect(card(page, "Add the bird. Codex.")).toBeVisible();
    await press(page, "Undo");
    await press(page, "Back to the whole workflow");

    await openPlan(page);
    await page.getByLabel("What should be different?").fill("Let Codex do it");
    await press(page, "Send");
    await see(page, "Codex now builds instead of Claude Code.");
    await press(page, "Keep it");
    await expect(card(page, "Add the bird. Codex.")).toBeVisible();
  },
);
