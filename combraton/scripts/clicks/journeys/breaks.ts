import { expect } from "playwright/test";

import { journey } from "../journey.ts";
import { card, letAgentDraw, panel, press, runFirst, see } from "../on-screen.ts";
import { buildOwl, draw, neverEnds } from "../plays.ts";

const play = { drawing: [draw("claude")], "Add the bird": [neverEnds, buildOwl] };
const lost = /^This page lost its connection at \d/;

journey("a step is stopped at work, and goes on", play, async ({ page }) => {
  await letAgentDraw(page);
  await runFirst(page);
  await expect(card(page, "Add the bird. Claude Code. Working.")).toBeVisible();
  await card(page, "Add the bird.").click();
  await see(panel(page, "Add the bird"), "Running sleep");
  await press(panel(page, "Add the bird"), "Stop");
  // The bar names the place, and the panel of the step, which is open, asks what to do.
  const bar = page.getByRole("region", { name: "This run" });
  await see(bar, "Paused at");
  await see(bar, "You stopped this step.");
  const question = panel(page, "Add the bird").getByRole("region", {
    name: "The run waits. What should happen now?",
  });
  await see(question, "You stopped this step.");
  await see(question, "Continue goes on where it stopped.");
  await press(question, "Continue");
  await see(page, "“Run the tests” passed.");
});

journey("the server is cut off in a run, and the page finds back", play, async (journey) => {
  const { page, cutOff, startAgain } = journey;
  await letAgentDraw(page);
  await runFirst(page);
  await card(page, "Add the bird.").click();
  await see(panel(page, "Add the bird"), "Running sleep");
  await press(page, "Back to the whole workflow");
  await cutOff();
  await see(page, lost);
  await startAgain();
  // Nobody loads the page again or presses anything: the run goes on by itself.
  await see(page, "“Run the tests” passed.");
  await expect(page.getByText(lost)).toBeHidden();
  await card(page, "Add the bird. Claude Code. Its check passed.").click();
  await see(panel(page, "Add the bird"), "The owl is in the list now.");
});
