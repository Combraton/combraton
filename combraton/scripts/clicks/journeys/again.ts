// "Start again" after a run that is over: the same once more, only from a step on, or a copy with another
// goal. The old run and the old work stay as they were.
import { expect, type Page, test } from "playwright/test";

import type { Play } from "../agents/play.ts";
import { journey } from "../journey.ts";
import {
  card,
  GOAL,
  letAgentDraw,
  openPlan,
  panel,
  press,
  pressRun,
  runFirst,
  see,
} from "../on-screen.ts";
import { buildOwl, buildWrongBird, draw } from "../plays.ts";

const play: Play = { drawing: [draw("claude")], "Add the bird": [buildOwl] };
const finished = "Finished. Not in your folder yet.";

const way = (page: Page, name: RegExp) =>
  page.getByRole("dialog", { name: "Start again" }).getByRole("button", { name });
const allRuns = (page: Page) => page.getByRole("list", { name: "All runs" });

/** Runs a new drawing to its end and opens "Start again" on its result. */
async function runOnce(page: Page): Promise<void> {
  await letAgentDraw(page);
  await runFirst(page);
  await see(page, finished);
  await press(page, "Start again");
}

journey(
  "a run is run again once its command was read, and the old one stays",
  play,
  async (all) => {
    const { page } = all;
    await runOnce(page);
    await expect(way(page, /^Start from a step/)).toBeEnabled();
    await expect(way(page, /^Copy with a new goal/)).toBeEnabled();
    await way(page, /^Run it again/).click();
    const question = page.getByRole("complementary", { name: "Run it again" });
    await see(question, "All 2 steps run, from the first one");
    // The window knows what was read in it before the first run. A new one knows nothing, so there the
    // first press does nothing.
    await page.reload();
    await press(question, "Run");
    await see(question, "Read this command first. Then press Run again.");
    await see(page, "Nothing has started yet.");
    await pressRun(page);

    await test.step("both runs are in the list, and the old one opens", async () => {
      await page.getByRole("tab", { name: /^Runs/ }).click();
      const rows = allRuns(page).getByRole("listitem");
      await expect(rows).toHaveCount(2);
      await see(rows.nth(0), "Run 2");
      await see(page, finished);
      await rows.nth(1).getByRole("button").click();
      await see(page, "You are looking at an old run: run 1.");
      await press(page, "Go to run 2");
      await expect(page.getByText("You are looking at an old run: run 1.")).toBeHidden();
    });
  },
);

journey(
  "a run from a step takes over what came before it, also after a reload",
  // If the first step ran again, it would add the wrong bird, and the tests would fail.
  { ...play, "Add the bird": [buildOwl, buildWrongBird] },
  async ({ page }) => {
    await runOnce(page);
    await way(page, /^Start from a step/).click();
    await see(page, "Choose the step to start from");
    await card(page, "Run the tests.").click();
    const question = page.getByRole("complementary", { name: "Start from step 2" });
    await see(question, /^1 step is taken over from run 1, and does not run again/);
    await pressRun(page);
    const isTaken = async () => {
      await see(page, "Run 2 began from step 2.");
      await see(page, "Step 1 is taken over from run 1.");
      await see(page, "“Run the tests” passed.");
      await see(page, finished);
    };
    await isTaken();
    await page.reload();
    await isTaken();
    await press(page, "Open run 1");
    await see(page, "You are looking at an old run: run 1.");
  },
);

journey(
  "a copy runs with the goal that was saved last, and the old work stays",
  play,
  async ({ page }) => {
    await runOnce(page);
    await way(page, /^Copy with a new goal/).click();
    const asks = page.getByRole("dialog", { name: "Copy with a new goal" });
    await asks.getByRole("textbox", { name: "The new goal" }).fill("Add the snowy owl");
    await press(asks, "Make the copy");
    const plan = panel(page, "The whole workflow");
    await see(plan, "Add the snowy owl");
    await see(plan, `The old goal was: “${GOAL}”`);
    await expect(card(page, "Add the bird.")).toHaveAccessibleName(/Written for the old goal/);

    await test.step("change the goal once more", async () => {
      await press(plan, "Change the goal");
      await plan.getByRole("textbox", { name: "The goal" }).fill("Add the barn owl");
      await see(page, /^Run is off\. Your new goal is not saved yet\./);
      await expect(page.getByRole("button", { name: "Run", exact: true })).toBeDisabled();
      await press(plan, "Save");
      await see(plan, "You changed the goal");
    });
    await pressRun(page);
    await see(page, finished);
    await openPlan(page);
    await see(plan, "Add the barn owl");
    await expect(plan.getByText("Add the snowy owl")).toBeHidden();

    await test.step("the old work is as it was", async () => {
      await press(plan, "Go there");
      await see(page, finished);
      await openPlan(page);
      await see(plan, GOAL);
      await expect(plan.getByText("Add the barn owl")).toBeHidden();
      await page.getByRole("tab", { name: /^Runs/ }).click();
      await expect(allRuns(page).getByRole("listitem")).toHaveCount(1);
    });
  },
);
