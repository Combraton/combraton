// "Make a schedule": the way to it and back, its fields, and that each of its sentences is true where the
// reader sits.
import { connectionLost } from "@combraton/web";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { works } from "@combraton/web/examples/works.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { openPlan } from "./liveExample";
import { aSecond, goesBy } from "./oneCommand";
import {
  nextMorning,
  panel,
  pressSwitch,
  scheduleExample,
  switchOn,
  tall,
  tuesday,
} from "./scheduleExample";

const plan = page.getByRole("complementary", { name: "The whole workflow" });
const make = plan.getByRole("button", { name: "Make a schedule" });
const why = () => document.querySelector("#why-no-schedule")?.textContent ?? "";
const at = panel.getByLabelText("Starts at");
const title = panel.getByRole("heading", { level: 2 });

describe("the way there", () => {
  it("begins in the Plan, and Escape leads back to the same place", async () => {
    using _time = tuesday();
    await using _screen = await scheduleExample({ name: "schedule-draft" }).show();
    await openPlan();
    await expect
      .element(plan.getByText("None. This work runs only when you press Run."))
      .toBeVisible();
    await make.click();
    await expect.element(title).toHaveTextContent("Make a schedule");
    await expect.element(title).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(plan.getByRole("heading", { name: "Schedule" })).toHaveFocus();
    await make.click();
    await panel.getByRole("button", { name: "Cancel" }).click();
    await expect.element(make).toBeVisible();
  });

  it("shows a ring around its title only to somebody who came with the keyboard", async () => {
    using _time = tuesday();
    const hasRing = () => title.element().matches(":focus-visible");
    await using _screen = await scheduleExample({ name: "schedule-draft" }).show({ whole: "plan" });
    await make.click();
    await expect.element(title).toHaveFocus();
    expect(hasRing()).toBe(false);
    await panel.getByRole("button", { name: "Cancel" }).click();
    (make.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(title).toHaveFocus();
    expect(hasRing()).toBe(true);
  });

  it("covers the drawing of a phone, without a second button that says yes to commands", async () => {
    using _time = tuesday();
    const example = scheduleExample({ name: "schedule-draft" });
    await using _screen = await example.show({ page: "schedule" }, 390, 844);
    await expect.element(switchOn).toBeVisible();
    await expect.element(title).toHaveFocus();
    // The one in the bar lies under the page, where nobody can press it.
    const runs = page.getByRole("button", { name: "Run", exact: true }).elements();
    expect(runs.filter((one) => one.closest("[inert]") === null)).toHaveLength(0);
    const { left, right } = panel.element().getBoundingClientRect();
    expect([left, right]).toEqual([0, 390]);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(1440);
    await panel.getByRole("button", { name: "Show the drawing" }).click();
    await expect.element(panel).not.toBeInTheDocument();
  });

  it("opens filled in as it was agreed, where the work has a schedule", async () => {
    using _time = tuesday();
    const example = scheduleExample({ name: "schedule-paused" });
    example.isKnown({
      times: { kind: "days", at: "07:30", weekdays: [1, 4] },
      minutes: 45,
      nextAt: null,
      paused: { why: "drawingChanged", text: "“Build” is new.", at: nextMorning },
    });
    await using _screen = await example.show({ whole: "plan" });
    await expect
      .element(plan.getByText(/^Every Monday and Thursday at 07:30\. Paused, so nothing/))
      .toBeVisible();
    await plan.getByRole("button", { name: "Change the schedule" }).click();
    await expect.element(title).toHaveTextContent("Change the schedule");
    await expect.element(at).toHaveValue("07:30");
    await expect.element(panel.getByLabelText("Stop after so many minutes")).toHaveValue("45");
    const pressed = ["Monday", "Tuesday", "Thursday"].map((day) =>
      panel.getByRole("button", { name: day }).element().getAttribute("aria-pressed"),
    );
    expect(pressed).toEqual(["true", "false", "true"]);
    await expect.element(switchOn).toHaveTextContent("Switch on the schedule");
    // One that is on is only changed.
    example.isKnown();
    await expect.element(switchOn).toHaveTextContent("Save the schedule");
  });

  it("does not lose what was set when Escape is pressed", async () => {
    using _time = tuesday();
    await using _screen = await scheduleExample().show({ page: "schedule" });
    await at.fill("10:15");
    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("{Escape}");
    await expect.element(at).toHaveValue("10:15");
  });
});

describe("the times", () => {
  it("can be chosen days, which then stand in the sentence", async () => {
    using _time = tuesday();
    const example = scheduleExample();
    await using _screen = await example.show({ page: "schedule" }, undefined, tall);
    await panel.getByRole("button", { name: "Chosen days" }).click();
    for (const day of ["Tuesday", "Wednesday", "Friday"]) {
      await panel.getByRole("button", { name: day }).click();
    }
    await at.fill("7.30");
    await expect
      .element(panel.getByText(/^Every Monday and Thursday at 07:30, while/))
      .toBeVisible();
    await userEvent.tab();
    await expect.element(at).toHaveValue("07:30");
    for (const day of ["Monday", "Thursday"]) {
      await panel.getByRole("button", { name: day }).click();
    }
    await expect.element(panel.getByText("Choose at least one day.").first()).toBeVisible();
    await expect.element(switchOn).toBeDisabled();
    expect(why()).toBe("Choose at least one day.");
  });

  it("can be every few hours", async () => {
    using _time = tuesday();
    const example = scheduleExample();
    await using _screen = await example.show({ page: "schedule" }, undefined, tall);
    await panel.getByRole("button", { name: "Every few hours" }).click();
    await panel.getByLabelText("First at").fill("18:00");
    await expect.element(panel.getByText(/^Every 4 hours, while this computer/)).toBeVisible();
    await expect.element(switchOn).toBeEnabled();
    aSecond();
    await pressSwitch();
    await expect
      .poll(() => example.saved[0]?.times)
      .toEqual({ kind: "hours", every: 4, firstAt: "18:00" });
  });

  it.each([
    ["Starts at", "", "Write a time from 00:00 to 23:59, such as 09:00."],
    ["Starts at", "abc", "Write a time from 00:00 to 23:59, such as 09:00."],
    [
      "Stop after so many minutes",
      "0",
      /^At the longest time: Write a whole number from 1 to 1440/,
    ],
    ["Stop after so many minutes", "1441", /^At the longest time: Write a whole number/],
    ["Stop after so many minutes", "", /^At the longest time: Write a whole number/],
  ])("say what is wrong: %s is %j", async (field, typed, words) => {
    using _time = tuesday();
    await using _screen = await scheduleExample().show({ page: "schedule" });
    await expect.element(switchOn).toBeEnabled();
    await panel.getByLabelText(field).fill(typed);
    await expect.element(switchOn).toBeDisabled();
    await expect.poll(why).toMatch(words);
    // At the field it stands once the person has left it.
    await expect.element(panel.getByLabelText(field)).toHaveAttribute("aria-invalid", "false");
    await userEvent.tab();
    await expect.element(panel.getByLabelText(field)).toHaveAttribute("aria-invalid", "true");
  });
});

describe("a sentence about time and sleep", () => {
  it("names this computer in the Mac app, and the next time", async () => {
    using _time = tuesday();
    await using _screen = await scheduleExample().show({ page: "schedule" }, undefined, tall);
    const sentence =
      /^Every weekday at 09:00, while this computer is awake and Combraton is running\. Next: tomorrow, 09:00/;
    await expect.element(panel.getByText(sentence)).toBeVisible();
    await expect
      .element(panel.getByText(/^You can close the window, but do not quit/))
      .toBeVisible();
    await expect.element(panel.getByText(/^The time of this computer/)).toBeVisible();
  });

  it("does not call a computer far away this one", async () => {
    using _time = tuesday();
    const example = scheduleExample({ host: { runsIn: "elsewhere" } });
    await using _screen = await example.show({ page: "schedule" }, undefined, tall);
    await expect
      .element(panel.getByText(/while Combraton is running and its computer is awake/))
      .toBeVisible();
    await expect.element(panel.getByText(/^The time of the computer that runs/)).toBeVisible();
    expect(panel.element().textContent).not.toContain("this computer");
    expect(panel.element().textContent).not.toContain("quit the app");
  });

  it("is told anew once the next time is over", async () => {
    using _time = tuesday();
    const example = scheduleExample();
    example.startsNext("2026-12-29T16:01:00.000Z");
    await using _screen = await example.show({ page: "schedule" }, undefined, tall);
    await expect.element(panel.getByText(/Next: today, 21:31/)).toBeVisible();
    example.startsNext(nextMorning);
    goesBy(66_000);
    await expect.element(panel.getByText(/Next: tomorrow, 09:00/)).toBeVisible();
  });

  it("does not ask without end where the clock of the page is ahead of the server", async () => {
    using _time = tuesday();
    const example = scheduleExample();
    example.startsNext("2026-12-29T15:59:00.000Z");
    await using _screen = await example.show({ page: "schedule" });
    await expect.element(switchOn).toBeEnabled();
    const { length } = example.asked;
    goesBy(60_000);
    await expect.element(switchOn).toBeEnabled();
    expect(example.asked).toHaveLength(length);
  });
});

describe("what else can happen meanwhile", () => {
  it("asks how a new folder gets ready, where nobody has said that yet", async () => {
    let isKnown = false;
    const example = scheduleExample({
      name: "schedule-setup",
      calls: (base) => ({
        toSchedule: (input) =>
          isKnown ? callsOf("schedule").toSchedule(input) : base.toSchedule(input),
        saveProjectSetup: async () => {
          isKnown = true;
          return {};
        },
      }),
    });
    await using _screen = await example.show({ page: "schedule" });
    await expect.element(switchOn).toBeDisabled();
    expect(why()).toBe("It cannot be switched on as it is now.");
    await panel.getByRole("button", { name: "Answer it now" }).click();
    const question = page.getByRole("dialog");
    // Nothing runs after this answer, so the button does not say so.
    await question.getByRole("button", { name: "Save", exact: true }).click();
    await expect.element(question).not.toBeInTheDocument();
    await expect.element(panel.getByText("npm ci")).toBeInTheDocument();
  });

  it("says that a schedule was made since the page was opened, before this one replaces it", async () => {
    using _time = tuesday();
    const example = scheduleExample();
    await using _screen = await example.show({ page: "schedule" });
    await expect.element(switchOn).toBeEnabled();
    example.isKnown();
    await expect.element(panel.getByText(/was changed since you opened this page/)).toBeVisible();
    await expect.element(at).toHaveValue("09:00");
  });

  it("stays while a run begins", async () => {
    using _time = tuesday();
    const example = scheduleExample({ name: "schedule-draft" });
    await using _screen = await example.show({ page: "schedule" }, undefined, tall);
    await at.fill("10:15");
    const runs = works.get("running")?.runs ?? [];
    expect(runs).toHaveLength(1);
    example.changeWork((work) => ({ ...work, state: "running", runs }));
    await expect.element(at).toHaveValue("10:15");
    await expect.element(switchOn).toBeEnabled();
  });

  it("switches nothing on without a connection", async () => {
    using _time = tuesday();
    const watches: { readonly lose: () => void }[] = [];
    const example = scheduleExample({
      calls: (base) => ({
        watchWork: (input, onUpdate, onProblem) => {
          watches.push({ lose: () => onProblem(connectionLost()) });
          return base.watchWork(input, onUpdate, onProblem);
        },
      }),
    });
    await using _screen = await example.show({ page: "schedule" });
    await expect.element(switchOn).toBeEnabled();
    watches.at(-1)?.lose();
    await expect.element(switchOn).toBeDisabled();
    expect(why()).toBe("This is off until the page is connected again.");
  });
});
