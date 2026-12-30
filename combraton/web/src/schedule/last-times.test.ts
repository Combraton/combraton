import type { DueTime } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { asksQuestion } from "../../examples/questions.ts";
import { scheduleOn } from "../../examples/schedules.ts";
import { done } from "../../examples/story.ts";
import { lineOf, originWords, pathToShow } from "./last-times.ts";

// A Tuesday, 21:30 in India.
const now = Date.parse("2026-12-29T16:00:00Z");
const india = "Asia/Kolkata";
const today = "2026-12-29T03:30:00Z";

const time = (change: Partial<DueTime>): DueTime => ({
  dueAt: today,
  since: today,
  count: 1,
  state: "started",
  text: "It started in time.",
  run: null,
  ...change,
});
const run = (state: "done" | "ended" | "needsYou" | "running" | "paused") => ({
  runId: "run-1",
  number: 9,
  state,
});
const line = (change: Partial<DueTime>, live?: typeof done) =>
  lineOf(time(change), live, { now, zone: india });

describe("what a question says of the schedule", () => {
  const said = (skipped: number, lastTimes: readonly DueTime[], runIds = ["run-1"]) =>
    originWords({ ...scheduleOn, zone: india, skipped, lastTimes }, runIds, now, india);
  const start = time({ run: run("needsYou") });

  it("says when it started the run that asks, and how much it skipped since then", () => {
    expect(said(0, [start])).toBe("The schedule started this run: today, 09:00.");
    expect(said(1, [start])).toBe(
      "The schedule started this run: today, 09:00. It skipped 1 time since then, because this run is still open.",
    );
    expect(said(3, [time({ state: "skipped", run: run("needsYou") }), start])).toBe(
      "The schedule started this run: today, 09:00. It skipped 3 times since then, because this run is still open.",
    );
    // Also when it is the new path of that run that asks.
    expect(said(0, [start], ["run-2", "run-1"])).toMatch(/^The schedule started/);
    const cut = time({ state: "stoppedAtLimit", run: run("needsYou") });
    expect(said(0, [cut], ["run-2", "run-1"])).toMatch(/^The schedule started/);
  });

  it("names the zone where the reader's clock shows another time", () => {
    const schedule = { ...scheduleOn, zone: india, lastTimes: [start] };
    expect(originWords(schedule, ["run-1"], now, "Europe/Berlin")).toBe(
      "The schedule started this run: today, 09:00 (Asia/Kolkata).",
    );
  });

  it("does not say that it started a run of the person, but that it waits for it", () => {
    const skipped = time({ state: "skipped", run: run("needsYou") });
    expect(said(2, [skipped])).toBe(
      "The schedule skipped 2 times, because this run is still open.",
    );
    expect(said(0, [])).toBeNull();
    expect(said(0, [start], ["run-7"])).toBeNull();
  });
});

describe("a time that started a run", () => {
  it("asks what the run asks, and leads to the answer", () => {
    expect(line({ run: run("needsYou") }, asksQuestion)).toEqual({
      when: "Today, 09:00",
      look: { word: "Needs you", tone: "needsYou" },
      text: `Run 9 asks: “${asksQuestion.requests[0]?.title}”`,
      leadsTo: "answer",
    });
  });

  it("says of a finished one whether it is in the folder, where the page knows it", () => {
    const text = "Run 9. It started in time.";
    const steps = done.steps.map(({ changedFiles: _none, ...step }) => step);
    const changed = { ...done, steps: steps.map((step) => ({ ...step, changedFiles: 2 })) };
    expect(line({ run: run("done") }, changed)).toMatchObject({
      look: { word: "Finished", tone: "quiet" },
      text: `${text} Not in your folder.`,
      leadsTo: "result",
    });
    // A run that only looked has nothing that could be in the folder.
    expect(line({ run: run("done") }, { ...done, steps }).text).toBe(text);
    const merged = { ...done, mergedAt: today };
    expect(line({ run: run("done") }, merged).text).toBe(`${text} In your folder.`);
    // An older run is not on this page, so nothing is said of its files. It opens like one in the list.
    expect(line({ run: run("done") })).toMatchObject({ text, leadsTo: "result" });
  });

  it("knows of a run at work as much as the page does, also when that is newer", () => {
    expect(line({ run: run("running") }, done).look.word).toBe("Finished");
    expect(line({ run: run("running") })).toMatchObject({
      look: { word: "Working" },
      leadsTo: null,
    });
  });

  it("follows the new path as long as that one goes on", () => {
    const from = { runId: done.runId, stepId: "tests", kind: "branch", note: "" } as const;
    const second = { ...asksQuestion, runId: "run-2", branchedFrom: from };
    expect(pathToShow([done, second], done.runId)).toBe(second);
    expect(pathToShow([done, { ...second, endedAt: today }], done.runId)).toBe(done);
    // Of two that are over, the one whose changes are in the folder.
    const merged = { ...second, endedAt: today, mergedAt: today };
    expect(pathToShow([done, merged], done.runId)).toBe(merged);
    // A new path of another run has no part in it.
    const other = { ...second, branchedFrom: { ...from, runId: "run-9" } };
    expect(pathToShow([done, other], done.runId)).toBe(done);
    expect(pathToShow([second], done.runId)).toBeUndefined();
  });

  it("says that the limit ended it", () => {
    const text = "It started in time. After 60 minutes of work it was ended.";
    expect(line({ state: "stoppedAtLimit", text, run: run("ended") })).toMatchObject({
      look: { word: "Stopped at its limit", tone: "quiet" },
      text: `Run 9. ${text}`,
    });
  });

  it("stays true when the run is gone", () => {
    expect(line({})).toMatchObject({ look: { word: "Started" }, text: "It started in time." });
  });
});

describe("a time that started nothing", () => {
  it("was left out because of an open run, in the words of the server", () => {
    const text = "Run 7 still waited for your answer, so no other one started.";
    expect(line({ state: "skipped", text, run: run("needsYou") }, asksQuestion)).toEqual({
      when: "Today, 09:00",
      look: { word: "Skipped", tone: "quiet" },
      text,
      leadsTo: null,
    });
  });

  it("was missed, once or several times in one line", () => {
    const text = "Combraton was not running.";
    expect(line({ state: "missed", text })).toMatchObject({
      look: { word: "Missed", tone: "quiet" },
      text: `${text} It was not made up for.`,
    });
    const three = { count: 3, since: "2026-12-25T03:30:00Z" };
    expect(line({ state: "missed", text, ...three })).toMatchObject({
      when: "Today, 09:00",
      look: { word: "Missed 3 times" },
      text: `The first one: Friday, 09:00. ${text} They were not made up for.`,
    });
  });

  it("could not start", () => {
    const text = "Codex could not work: not installed, switched off or not signed in.";
    expect(line({ state: "refused", text })).toMatchObject({
      look: { word: "Did not start", tone: "failed" },
      text,
    });
  });
});
