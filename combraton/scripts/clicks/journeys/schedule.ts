// A workflow on a schedule: only somebody who has read all of it switches it on, a changed drawing
// pauses it, and at its time a run starts with nobody there.
import { expect, type Locator, type Page, test } from "playwright/test";

import type { Move } from "../agents/play.ts";
import { nextMorning } from "../clock.ts";
import { journey } from "../journey.ts";
import { card, letAgentDraw, openPlan, panel, press, see } from "../on-screen.ts";
import { buildOwl, draw } from "../plays.ts";
import { PROOF } from "../project.ts";

const makes = (page: Page) => page.getByRole("complementary", { name: "Make a schedule" });
const changes = (page: Page) => page.getByRole("complementary", { name: "Change the schedule" });
const theSchedule = (page: Page) => page.getByRole("region", { name: "This schedule" });

/** Opens the page from the Plan, and answers how a copy gets ready, which a project is asked once. */
async function openMakeSchedule(page: Page): Promise<Locator> {
  await openPlan(page);
  await see(page, "None. This work runs only when you press Run.");
  await press(page, "Make a schedule");
  const form = makes(page);
  await press(form, "Answer it now");
  await press(page.getByRole("dialog"), "Save");
  await see(form, PROOF);
  return form;
}

/** Presses until all of it was in sight for long enough, as the page asks for it. */
async function readAndSwitchOn(form: Locator): Promise<void> {
  await test.step("read all of it and switch it on", async () => {
    await expect(async () => {
      await press(form, "Switch on the schedule");
      await expect(form).toBeHidden({ timeout: 2000 });
    }).toPass();
  });
}

journey(
  "a schedule is read and switched on, pauses itself, is paused and removed",
  { drawing: [draw("claude")] },
  async ({ page, asked }) => {
    await letAgentDraw(page);
    const form = await openMakeSchedule(page);
    // Nobody can have read it yet, so the first press does nothing.
    await press(form, "Switch on the schedule");
    await see(form, "Read all of this first. Then press again.");
    await readAndSwitchOn(form);
    const schedule = theSchedule(page);
    await see(schedule, "Every weekday at 09:00");
    await see(schedule, /^On$/);
    await see(schedule, /^Next: .*09:00\.$/);

    await card(page, "Add the bird.").click();
    await page.getByRole("combobox", { name: "Agent", exact: true }).selectOption("Codex");
    await see(page, "Codex now builds instead of Claude Code. Saved.");
    await press(page, "Back to the whole workflow");
    await page.getByRole("tab", { name: "Schedule", exact: true }).click();
    await see(schedule, /^Paused$/);
    await see(schedule, "Codex now builds instead of Claude Code.");

    await press(schedule, "Read it and switch it on");
    await see(changes(page), PROOF);
    await readAndSwitchOn(changes(page));
    await see(schedule, /^On$/);

    await press(schedule, "Pause");
    await see(schedule, /^Paused$/);
    await see(schedule, "You paused it.");
    await press(schedule, "Remove");
    await press(page.getByRole("dialog"), "Remove the schedule");
    await see(page, "None. This work runs only when you press Run.");
    await expect(page.getByRole("tab", { name: "Schedule", exact: true })).toBeHidden();
    // Only the drawing was ever asked of an agent: no yes to a schedule starts a run.
    expect(asked()).toEqual(["drawing"]);
  },
);

const asksFirst: readonly Move[] = [
  { do: "ask", question: "Which owl?", answers: ["Barn owl", "Snowy owl"] },
  ...buildOwl,
];

journey(
  "at its time a run starts by itself, asks, and is finished after the answer",
  { drawing: [draw("claude")], "Add the bird": [asksFirst] },
  async ({ page, cutOff, startAgain, asked }) => {
    await letAgentDraw(page);
    await readAndSwitchOn(await openMakeSchedule(page));
    const whole = panel(page, "The whole workflow");
    await see(whole, "No time was due yet.");
    expect(asked()).toEqual(["drawing"]);
    await cutOff();
    await startAgain(nextMorning());
    // Nobody pressed Run. The page finds back to the server, and the run is there.
    await see(page, "Which owl?");
    await page.getByRole("tab", { name: "Schedule", exact: true }).click();
    await see(whole, "Run 1 asks: “Which owl?”");
    await press(whole, "Answer");
    await see(panel(page, "Needs you"), /^The schedule started this run: .*09:00\.$/);
    await press(panel(page, "Needs you"), "Close");
    await page
      .getByRole("group", { name: "The drawing" })
      .getByRole("button", { name: "Snowy owl" })
      .click();
    await see(page, "“Run the tests” passed.");
    await page.getByRole("tab", { name: "Schedule", exact: true }).click();
    await see(whole, "Run 1. It started in time. Not in your folder.");
  },
);
