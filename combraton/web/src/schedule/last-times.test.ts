import type { DueTime } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { asksQuestion } from "../../examples/questions.ts";
import { done } from "../../examples/story.ts";
import { lineOf } from "./last-times.ts";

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
    expect(line({ run: run("done") }, done)).toMatchObject({
      look: { word: "Finished", tone: "quiet" },
      text: `${text} Not in your folder.`,
      leadsTo: "result",
    });
    const merged = { ...done, mergedAt: today };
    expect(line({ run: run("done") }, merged).text).toBe(`${text} In your folder.`);
    // An older run is not on this page, so nothing is said of it and nothing leads there.
    expect(line({ run: run("done") })).toMatchObject({ text, leadsTo: null });
  });

  it("knows of a run at work as much as the page does, also when that is newer", () => {
    expect(line({ run: run("running") }, done).look.word).toBe("Finished");
    expect(line({ run: run("running") })).toMatchObject({
      look: { word: "Working" },
      leadsTo: null,
    });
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
