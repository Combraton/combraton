// "Run it now" at a schedule starts nothing by itself. It leads to the question that every other run of
// the person has, or to the run that is open, and leaves the schedule as it is.
import type { WorkState } from "@combraton/drawing/views";
import { toldAgain } from "@combraton/web/examples/more-runs.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { question, run } from "./againExample";
import { nextMorning, scheduleExample, tuesday } from "./scheduleExample";

const whole = page.getByRole("complementary", { name: "The whole workflow" });
const card = whole.getByRole("region", { name: "This schedule" });
const now = card.getByRole("button", { name: "Run it now" });
const tab = whole.getByRole("tab", { name: "Schedule" });

/** A schedule that is on, and everything that the page sends to change something. */
function open(name: "schedule-on" | "schedule-draft") {
  const sent: string[] = [];
  const says = (what: string) => async () => {
    sent.push(what);
    return { runId: "run-new" };
  };
  // The question counts only for the drawing on the page.
  let version = 0;
  const example = scheduleExample({
    name,
    calls: () => ({
      toRunAgain: async (input) => ({ ...(await toldAgain()(input)), version }),
      startRun: says("startRun"),
      runAgain: says("runAgain"),
      saveSchedule: says("saveSchedule"),
      pauseSchedule: says("pauseSchedule"),
    }),
  });
  example.changeWork((work) => {
    version = work.version;
    return work;
  });
  example.isKnown();
  return { example, sent };
}

describe("Run it now", () => {
  it("leads to the question before another run, and Cancel leads back to the schedule", async () => {
    using _time = tuesday();
    const { example, sent } = open("schedule-on");
    await using _screen = await example.show({ whole: "schedule" });
    await now.click();
    await expect.element(question.getByRole("heading", { name: "Run it again" })).toHaveFocus();
    await expect.element(run).toBeEnabled();
    await question.getByRole("button", { name: "Back to the schedule" }).click();
    await expect.element(tab).toHaveFocus();
    await now.click();
    await expect.element(run).toBeEnabled();
    await userEvent.keyboard("{Escape}");
    await expect.element(tab).toHaveFocus();
    // The next time is still to come, and nothing was started or changed on the way.
    await expect.element(card.getByText("Next: tomorrow, 09:00", { exact: false })).toBeVisible();
    expect(sent).toEqual([]);
  });

  it("leads to the commands and Run of a work that never ran", async () => {
    using _time = tuesday();
    const { example, sent } = open("schedule-draft");
    await using _screen = await example.show({ whole: "schedule" });
    await now.click();
    const plan = whole.getByRole("tab", { name: "Plan" });
    await expect.element(plan).toHaveAttribute("aria-selected", "true");
    await expect.element(whole.getByText("1 command that runs on your computer")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Run", exact: true })).toBeVisible();
    expect(sent).toEqual([]);
  });

  const runs = whole.getByRole("tab", { name: /^Runs/, selected: true });
  const needsYou = page.getByRole("complementary", { name: "Needs you" });
  it.each([
    ["running", runs],
    ["needsYou", needsYou],
    ["paused", runs],
  ] as const satisfies readonly (readonly [WorkState, unknown])[])(
    "leads to the open run while there is one: %s",
    async (state, there) => {
      using _time = tuesday();
      const { example, sent } = open("schedule-on");
      example.changeWork((work) => ({
        ...work,
        state,
        runs: work.runs.map((one) => ({ ...one, state, endedAt: null })),
      }));
      await using _screen = await example.show({ whole: "schedule" });
      const toRun = card.getByRole("button", { name: "Go to the open run" });
      await expect.element(toRun).toBeVisible();
      expect(now.elements()).toHaveLength(0);
      await toRun.click();
      await expect.element(there).toBeVisible();
      expect(question.elements()).toHaveLength(0);
      expect(sent).toEqual([]);
    },
  );

  it("says that this run has no limit and uses up no time", async () => {
    using _time = tuesday();
    const { example } = open("schedule-on");
    example.isKnown({ nextAt: nextMorning });
    await using _screen = await example.show({ whole: "schedule" });
    await expect
      .element(card.getByText(/That run is yours: it has no limit, and no time of the schedule/))
      .toBeVisible();
  });
});
