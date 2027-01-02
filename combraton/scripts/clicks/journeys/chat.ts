import { expect } from "playwright/test";

import { journey } from "../journey.ts";
import { card, GOAL, letAgentDraw, panel, press, runFirst, see } from "../on-screen.ts";
import { buildOwl, draw } from "../plays.ts";
import { WITH_OWL } from "../project.ts";

journey(
  "a normal chat",
  { chat: [[{ do: "say", text: "There are two birds: the robin and the wren." }]] },
  async ({ page }) => {
    await page.getByRole("textbox").fill("Which birds are in the list?");
    await page.keyboard.press("Enter");
    await see(page, "There are two birds: the robin and the wren.");
    await see(page, "Which birds are in the list?");
  },
);

journey(
  "a chat without a project becomes a workflow in a folder",
  { drawing: [draw("claude")] },
  async ({ page }) => {
    await press(page, "New chat");
    const list = page.getByRole("dialog");
    await see(list, "Open another folder");
    await list.getByRole("option", { name: "Skip: chat without a project" }).click();
    await expect(list).toBeHidden();
    await page.getByRole("textbox").fill(GOAL);
    await press(page, "Workflow");
    const start = page.getByRole("region", { name: "New workflow" });
    await see(start, "Which folder is it for?");
    await start.getByRole("button", { name: /^birds/ }).click();
    await see(page, "Write your goal below. The agent draws the steps");
    await expect(page.getByRole("textbox")).toHaveText(GOAL);
    await press(page, "Draw the workflow");
    await see(page, "Not started. Nothing runs until you press Run.");
    await expect(card(page, "Add the bird. Claude Code.")).toBeVisible();
  },
);

// The agent that adds the bird asks first which one.
const asksWhich = {
  drawing: [draw("claude")],
  "Add the bird": [
    [{ do: "ask", question: "Which owl?", answers: ["Barn owl", "Snowy owl"] }, ...buildOwl],
  ],
} as const;

journey(
  "a chat shows what it changed, and Needs you leaves the message alone",
  {
    chat: [
      [
        { do: "write", file: "birds.mjs", text: WITH_OWL },
        { do: "say", text: "The owl is in the list now." },
      ],
    ],
  },
  async ({ page }) => {
    const message = page.getByRole("textbox");
    await message.fill("Add the owl");
    await page.getByRole("button", { name: /^Needs you/ }).click();
    const list = panel(page, "Nothing is waiting.");
    await expect(list).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await expect(message).toHaveText("Add the owl");
    await message.press("End");
    await message.pressSequentially(" to the list");
    await message.press("Enter");
    await see(page, "The owl is in the list now.");
    await see(page, "Done: the change is made in 1 file.");
    await page.getByRole("button", { name: "1 file changed" }).click();
    const files = panel(page, "Changed files");
    await files.getByRole("button", { name: /birds\.mjs/ }).click();
    await see(files, /owl/);
  },
);

journey(
  "an agent asks, and gets its answer in the chat of its step",
  asksWhich,
  async ({ page }) => {
    await letAgentDraw(page);
    await runFirst(page);
    await see(page, "Which owl?");
    await card(page, "Add the bird. Claude Code.").click();
    await press(panel(page, "Add the bird"), "Open full chat");
    await see(page, "Which owl?");
    await page.getByRole("button", { name: "Snowy owl" }).click();
    // What the agent did on its way stands open, also once the step is done.
    await see(page, "You answered: Snowy owl");
    await see(page, "The owl is in the list now.");
  },
);

journey(
  "an agent asks, and gets its answer on the card of its step",
  asksWhich,
  async ({ page }) => {
    await letAgentDraw(page);
    await runFirst(page);
    await see(page, "Which owl?");
    const drawing = page.getByRole("group", { name: "The drawing" });
    await drawing.getByRole("button", { name: "Snowy owl" }).click();
    await expect(drawing.getByText("Which owl?")).toBeHidden();
    await page.getByRole("button", { name: /^Needs you/ }).click();
    await see(panel(page, "Needs you"), "Snowy owl");
    await press(page, "Close");
    await card(page, "Add the bird. Claude Code.").click();
    const step = panel(page, "Add the bird");
    await see(step, "You answered: Snowy owl");
  },
);
