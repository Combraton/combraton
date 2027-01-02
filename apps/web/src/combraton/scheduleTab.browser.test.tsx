// The tab "Schedule": one press pauses, nothing here switches it on, and the
// page never says more than the server has said.
import { connectionLost } from "@combraton/web";
import { CallError, type ScheduleView, type WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { act } from "../../test/render";
import { nextMorning, panel, scheduleExample, switchOn, tuesday } from "./scheduleExample";

const whole = page.getByRole("complementary", { name: "The whole workflow" });
const card = whole.getByRole("region", { name: "This schedule" });
const button = (name: string | RegExp) => card.getByRole("button", { name });
const pause = button(/^Paus/);
const tab = whole.getByRole("tab", { name: "Schedule" });
const question = page.getByRole("dialog");
const press = (name: RegExp) => (button(name).element() as HTMLElement).click();

/** Goes on once React has drawn all that this brings, for a test that says that nothing came of it. */
const andItIsDrawn = (happens: () => void) => act(happens);

const pausedBy = (why: NonNullable<ScheduleView["paused"]>["why"], text: string) => ({
  nextAt: null,
  paused: { why, text, at: "2026-12-29T15:00:00.000Z" },
});

/** Calls that the test answers itself, and how often each was asked. */
function slowServer(name = "schedule-on", startsArchived = false) {
  let archived = startsArchived;
  let tellRows = () => {};
  const asked: string[] = [];
  const answers: { readonly yes: () => void; readonly no: (error: Error) => void }[] = [];
  const watches: (() => void)[] = [];
  const slow = (call: string) => () => {
    asked.push(call);
    return new Promise<object>((resolve, reject) => {
      answers.push({ yes: () => resolve({}), no: reject });
    });
  };
  const example = scheduleExample({
    name,
    calls: (base) => ({
      pauseSchedule: slow("pause"),
      removeSchedule: slow("remove"),
      archiveWork: slow("archive"),
      watchAllWork: (input, onUpdate, onProblem) =>
        base.watchAllWork(
          input,
          (update) => {
            if (update.type !== "whole") return onUpdate(update);
            const own = (row: WorkRow) => (row.workId === name ? { ...row, archived } : row);
            tellRows = () => onUpdate({ ...update, rows: update.rows.map(own) });
            return tellRows();
          },
          onProblem,
        ),
      watchWork: (input, onUpdate, onProblem) => {
        watches.push(() => onProblem(connectionLost()));
        return base.watchWork(input, onUpdate, onProblem);
      },
    }),
  });
  example.isKnown();
  return {
    ...example,
    asked,
    last: () => answers.at(-1),
    lose: () => watches.at(-1)?.(),
    unarchived: () => {
      archived = false;
      tellRows();
    },
  };
}

describe("Pause", () => {
  it("is one press without a question, and is on its way until the server's news have it", async () => {
    using _time = tuesday();
    const example = slowServer();
    await using _screen = await example.show({ whole: "schedule" });
    await pause.click();
    await expect
      .element(card.getByText(/^The pause is on its way\. Until Combraton/))
      .toBeVisible();
    expect(question.elements()).toHaveLength(0);
    // Nothing on the page says already that it is paused, and a second press sends nothing.
    await expect.element(card.getByText("On", { exact: true })).toBeVisible();
    press(/^Pausing/);
    expect(example.asked).toEqual(["pause"]);
    // The call was answered, but the work does not say yet that it is paused.
    await andItIsDrawn(() => example.last()?.yes());
    expect(card.getByText(/^The pause is on its way/).elements()).toHaveLength(1);
    expect(pause.element().textContent).toBe("Pausing…");
    expect(card.getByText(/paused/i).elements()).toHaveLength(0);
    example.isKnown(pausedBy("you", "You paused it."));
    await expect.element(card.getByText("Paused", { exact: true })).toBeVisible();
    await expect.element(card.getByText(/^You paused it\. Nothing starts by itself/)).toBeVisible();
    expect(pause.elements()).toHaveLength(0);
  });

  it("does not lead away with the second click of a double click", async () => {
    using _time = tuesday();
    const example = slowServer();
    example.isKnown(pausedBy("you", "You paused it."));
    await using _screen = await example.show({ whole: "schedule" });
    // The news were quick, so this button lies already where "Pause" was.
    const on = button("Switch it on again");
    await expect.element(on).toBeVisible();
    const secondClick = new MouseEvent("click", { bubbles: true, detail: 2 });
    await andItIsDrawn(() => void on.element().dispatchEvent(secondClick));
    expect(panel.elements()).toHaveLength(0);
  });

  it("can be pressed again when the server said no", async () => {
    using _time = tuesday();
    const example = slowServer();
    await using _screen = await example.show({ whole: "schedule" });
    await pause.click();
    await expect.poll(() => example.asked).toHaveLength(1);
    const no = { reason: "failed", message: "It could not be paused.", nextAction: "Try again." };
    example.last()?.no(new CallError({ ...no, reason: "failed" }));
    await expect.element(card.getByRole("alert")).toBeVisible();
    await pause.click();
    expect(example.asked).toEqual(["pause", "pause"]);
  });

  it("is off without a connection, and says why", async () => {
    using _time = tuesday();
    const example = slowServer();
    await using _screen = await example.show({ whole: "schedule" });
    await expect.element(pause).toBeEnabled();
    example.lose();
    await expect.element(pause).toBeDisabled();
    await expect.element(card.getByText(/^This is off until the page is/)).toBeVisible();
  });
});

describe("a schedule that is paused", () => {
  it.each([
    ["you", "You paused it.", "Switch it on again"],
    ["drawingChanged", "“Build” is new.", "Read it and switch it on"],
    ["folderSetupChanged", "Other ignored files are copied now.", "Read it and switch it on"],
    ["archived", "This work was put in the archive.", "Read it and switch it on"],
    ["cannotStart", "The project has no commit yet. Make one.", "See what it needs"],
  ] as const)("says why (%s), and its button only leads to the page of the yes", async (...of) => {
    const [why, text, name] = of;
    using _time = tuesday();
    const example = slowServer();
    example.isKnown(pausedBy(why, text));
    await using _screen = await example.show({ whole: "schedule" });
    await expect.element(card.getByText(text, { exact: false })).toBeVisible();
    const isItsOwn = why !== "you";
    expect(card.getByText("It paused itself.").elements()).toHaveLength(isItsOwn ? 1 : 0);
    await button(name).click();
    await expect.element(panel).toBeVisible();
    expect([...example.saved, ...example.asked.filter((call) => call !== "toSchedule")]).toEqual(
      [],
    );
    await panel.getByRole("button", { name: "Back to the schedule" }).click();
    await expect.element(tab).toHaveFocus();
  });
});

describe("a schedule whose saved time cannot be read", () => {
  const stuck = /Nobody knows its next time, so nothing starts\. Press “Change” and switch it on/;

  it("does not say that it is on, and its button leads to a new yes", async () => {
    using _time = tuesday();
    const example = slowServer();
    example.isKnown({ nextAt: null });
    await using _screen = await example.show({ whole: "schedule" });
    await expect.element(card.getByText(stuck)).toBeVisible();
    await expect.element(card.getByText("Starts nothing", { exact: true })).toBeVisible();
    expect(card.getByText("On", { exact: true }).elements()).toHaveLength(0);
    expect(card.getByText(/It can start only while/).elements()).toHaveLength(0);
    await button("Change").click();
    await expect.element(switchOn).toHaveTextContent("Switch on the schedule");
  });

  it("says the same in the Plan and in the line over the drawing", async () => {
    using _time = tuesday();
    const example = slowServer();
    example.isKnown({ nextAt: null });
    await using _screen = await example.show({ whole: "plan" });
    await expect.element(whole.getByText(stuck)).toBeVisible();
    const line = page.getByRole("button", { name: /^Every weekday at 09:00/ });
    await expect.element(line).toHaveTextContent("Every weekday at 09:00, starts nothing");
  });
});

describe("a work in the archive", () => {
  it("has to come out first, and that alone switches nothing on", async () => {
    using _time = tuesday();
    const example = slowServer("schedule-on", true);
    example.isKnown(pausedBy("archived", "This work was put in the archive."));
    await using _screen = await example.show({ whole: "schedule" });
    await button("Unarchive this work").click();
    await expect.poll(() => example.asked).toEqual(["archive"]);
    expect(button("Read it and switch it on").elements()).toHaveLength(0);
    example.unarchived();
    await expect.element(button("Read it and switch it on")).toBeVisible();
    await expect.element(card.getByText("Paused", { exact: true })).toBeVisible();
  });
});

describe("Remove", () => {
  it("asks once, says what stays, and leads to the Plan", async () => {
    using _time = tuesday();
    const example = slowServer("schedule-waits");
    await using _screen = await example.show({ whole: "schedule" });
    await button("Remove").click();
    await expect.element(question.getByText(/All its runs and their results stay\./)).toBeVisible();
    await expect.element(question.getByText(/The run that is open now goes on\./)).toBeVisible();
    await question.getByRole("button", { name: "Keep it" }).click();
    expect(example.asked).toEqual([]);
    await button("Remove").click();
    await question.getByRole("button", { name: "Remove the schedule" }).click();
    await expect.poll(() => example.asked).toEqual(["remove"]);
    example.changeWork(({ schedule: _schedule, ...work }) => work);
    await expect.element(tab).not.toBeInTheDocument();
    example.last()?.yes();
    await expect.element(whole.getByRole("heading", { name: "Schedule" })).toHaveFocus();
    await expect.element(whole.getByText(/^None\. This work runs only when/)).toBeVisible();
  });

  it("can take long: who closed the question sees it on its way, a no, and is not led away", async () => {
    using _time = tuesday();
    const example = slowServer();
    await using _screen = await example.show({ whole: "schedule" });
    const yes = question.getByRole("button", { name: "Remove the schedule" });
    const closeWhileOnItsWay = async () => {
      await yes.click();
      await expect.element(question.getByText(/^It is on its way\./)).toBeVisible();
      await question.getByText("Close", { exact: true }).click();
      await expect.element(button("Removing…")).toBeVisible();
    };
    await button("Remove").click();
    await closeWhileOnItsWay();
    example.last()?.no(new CallError({ reason: "failed", message: "No.", nextAction: "Again." }));
    await expect.element(question.getByRole("alert")).toBeVisible();
    await closeWhileOnItsWay();
    expect(example.asked).toEqual(["remove", "remove"]);
    example.changeWork(({ schedule: _schedule, ...work }) => work);
    await expect.element(tab).not.toBeInTheDocument();
    await andItIsDrawn(() => example.last()?.yes());
    const result = whole.getByRole("tab", { name: "Result" });
    expect(result.element().getAttribute("aria-selected")).toBe("true");
  });
});

describe("the last times", () => {
  it("lead to what waits, and say what the server said of the rest", async () => {
    await using _screen = await scheduleExample({ name: "schedule-waits" }).show({
      whole: "schedule",
    });
    const lines = whole.getByRole("listitem");
    await expect.element(lines.first()).toBeVisible();
    const words = [
      "Skipped",
      "Needs you",
      "Stopped at its limit",
      "Did not start",
      "Missed 3 times",
    ];
    expect(
      lines.elements().map((line, at) => line.textContent?.includes(words[at] ?? "?")),
    ).toEqual(words.map(() => true));
    await expect.element(card.getByText(/^1 time was skipped because of/)).toBeVisible();
    await whole.getByRole("button", { name: "Answer", exact: true }).click();
    const waits = page.getByRole("complementary", { name: /Needs you/i });
    // The person was not there when this run began, so its question says where it comes from.
    const from = /^The schedule started this run: .*, 09:00\. It skipped 1 time since then/;
    await expect.element(waits.getByText(from)).toBeVisible();
    expect(waits.getByText(/^The schedule/).elements()).toHaveLength(1);
  });

  it("have a run that starts while the person looks", async () => {
    using _time = tuesday();
    const example = slowServer("schedule-waits");
    await using _screen = await example.show({ whole: "schedule" });
    await expect.element(whole.getByText("No time was due yet.")).toBeVisible();
    const dueAt = "2026-12-29T15:59:00.000Z";
    const run = { runId: "schedule-waits-run-1", number: 2, state: "running" as const };
    const text = "It started in time.";
    example.isKnown({
      nextAt: nextMorning,
      lastTimes: [{ dueAt, since: dueAt, count: 1, state: "started", text, run }],
    });
    await expect.element(whole.getByText("Today, 21:29", { exact: true })).toBeVisible();
    await expect.element(whole.getByText(/^Run 2 asks: /)).toBeVisible();
    await expect.element(card.getByText(/It starts only if the open run is over/)).toBeVisible();
  });
});
