import { expect } from "playwright/test";

import { journey } from "../journey.ts";
import { card, letAgentDraw, panel, press, runFirst, see } from "../on-screen.ts";
import { buildOwl, draw } from "../plays.ts";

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

// The agent that adds the bird asks first which one.
const asksWhich = {
  drawing: [draw("claude")],
  "Add the bird": [
    [{ do: "ask", question: "Which owl?", answers: ["Barn owl", "Snowy owl"] }, ...buildOwl],
  ],
} as const;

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
    // The chat folds what the agent said on its way once the step is done.
    const step = panel(page, "Add the bird");
    await step.getByRole("button", { name: /^Worked for/ }).click();
    await see(step, "You answered: Snowy owl");
  },
);
