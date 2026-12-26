import type { RunLog, RunLogEvent } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { done, minute, runAt, step } from "../../examples/story.ts";
import { lastTrouble } from "./trouble.ts";

const linesOf = (...events: readonly RunLogEvent[]): RunLog["lines"] =>
  events.map((event, index) => ({ number: index + 1, at: minute(index), event }));
const check = (exitCode: number | null, stepId = "tests"): RunLogEvent => ({
  type: "check",
  stepId,
  round: 1,
  command: "npm test",
  exitCode,
  milliseconds: 1000,
  output: exitCode === 0 ? "" : "1 failed",
  missing: 0,
  cutOff: false,
});
const paused = (byYou = false): RunLogEvent => ({
  type: "paused",
  stepId: "build",
  text: "Codex has no credit left.",
  byYou,
});
const pausedAt = (stepId: string): RunLogEvent => ({
  type: "paused",
  stepId,
  text: "Codex has no credit left.",
  byYou: false,
});
const goesOn = { type: "continued", stepId: "build", redo: true, note: "" } as const;
const running = runAt("Codex mends it.", []);

describe("the last thing that went wrong in a run", () => {
  it("is nothing while every check passes and only the person stopped it", () => {
    expect(lastTrouble(linesOf(check(0), paused(true)), done)).toBeNull();
  });

  it("is over when the same check passed later", () => {
    const trouble = lastTrouble(linesOf(check(1), check(0)), done);
    expect(trouble).toMatchObject({
      number: 1,
      over: "Went wrong once, then fixed",
      sentence: "The check failed with exit code 1. Nothing was merged.",
      output: null,
    });
    expect(lastTrouble(linesOf(check(1), check(2), check(0)), done)).toMatchObject({
      number: 2,
      over: "Went wrong 2 times, then fixed",
    });
  });

  it("says it in the sentence of the server, as the card does", () => {
    const told = { ...check(1), line: "1 of 38 tests failed." } as RunLogEvent;
    expect(lastTrouble(linesOf(told, check(0)), done)?.sentence).toBe(
      "1 of 38 tests failed. Nothing was merged.",
    );
  });

  it("is not over when another check passed, or when the person let the run go on", () => {
    const other = linesOf(check(1), check(0, "review"));
    expect(lastTrouble(other, done)).toMatchObject({ over: null, output: "1 failed" });
    const letOn = linesOf(check(1), pausedAt("tests"), { ...goesOn, stepId: "tests", redo: false });
    expect(lastTrouble(letOn, done)).toMatchObject({
      over: null,
      sentence: "Codex has no credit left. You went on without it.",
    });
  });

  it("says that a run which still works goes on", () => {
    expect(lastTrouble(linesOf(check(null)), running)?.sentence).toBe(
      "The check did not run to its end. The run goes on.",
    );
  });

  it("is the reason of a pause, until the run goes on", () => {
    const pause = {
      stepId: "build",
      why: "limitReached",
      text: "",
      output: null,
      actions: [],
    } as const;
    const stands = runAt("", [], { state: "paused", pause: { ...pause, exitCode: null } });
    expect(lastTrouble(linesOf(paused()), stands)).toMatchObject({
      sentence: "Codex has no credit left.",
      over: null,
    });
  });

  it("is over after a fault of our own once the run came to a good end", () => {
    const text = "Something went wrong inside.";
    const fault = linesOf(
      { type: "paused", stepId: null, text, byYou: false },
      { type: "continued", stepId: null, redo: false, note: "" },
    );
    expect(lastTrouble(fault, done)).toMatchObject({ over: "Went wrong once, then fixed" });
    expect(lastTrouble(fault, running)).toMatchObject({
      over: null,
      sentence: "Something went wrong inside. The run goes on.",
    });
    expect(lastTrouble(fault, runAt("", [], { state: "ended" }))).toMatchObject({
      over: null,
      sentence: "Something went wrong inside.",
    });
  });

  it("is over after a pause only when the step that stopped came to a good end later", () => {
    const lines = linesOf(paused(), { ...goesOn, redo: false });
    const build = (state: "working" | "done" | "failed", from: number, to: number | null) =>
      step("build", state, { startedAt: minute(from), endedAt: to === null ? null : minute(to) });
    const now = runAt("", [build("working", 2, null)]);
    expect(lastTrouble(lines, now)).toMatchObject({
      over: null,
      sentence: "Codex has no credit left. The run goes on.",
    });
    const well = { ...done, steps: [build("done", 2, 5)] };
    expect(lastTrouble(lines, well)?.over).toBe("Went wrong once, then fixed");
    // The review had its end before the pause, and the person went on past it.
    const review = { ...done, steps: [build("done", -5, -1)] };
    expect(lastTrouble(lines, review)).toMatchObject({
      over: null,
      sentence: "Codex has no credit left. You went on without it.",
    });
    const badly = { ...done, steps: [build("failed", 2, 5)] };
    expect(lastTrouble(lines, badly)?.over).toBeNull();
  });

  it("is the last one that is not mended, when a later one is", () => {
    const lines = linesOf(paused(), { ...goesOn, redo: false }, check(1), check(0));
    expect(lastTrouble(lines, { ...done, steps: [] })).toMatchObject({ number: 1, over: null });
  });

  it("does not say that nothing was merged once the person has merged", () => {
    const merged = { ...done, mergedAt: minute(40) };
    expect(lastTrouble(linesOf(check(1), check(0)), merged)?.sentence).toBe(
      "The check failed with exit code 1.",
    );
    // The person can have merged the other path.
    expect(lastTrouble(linesOf(check(1), check(0)), done, [done, merged])?.sentence).toBe(
      "The check failed with exit code 1.",
    );
  });
});
