import type { RunLog, RunLogEvent } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { done, minute, runAt } from "../../examples/story.ts";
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
});
const paused = (byYou = false): RunLogEvent => ({
  type: "paused",
  stepId: "build",
  text: "Codex has no credit left.",
  byYou,
});
const goesOn: RunLogEvent = { type: "continued", stepId: "build", redo: true, note: "" };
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

  it("is not over when another check passed, or when the person let the run go on", () => {
    const other = linesOf(check(1), check(0, "review"));
    expect(lastTrouble(other, done)).toMatchObject({ over: null, output: "1 failed" });
    const letOn = linesOf(check(1), { ...goesOn, redo: false });
    expect(lastTrouble(letOn, done)).toMatchObject({ number: 1, over: null });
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
    expect(lastTrouble(linesOf(paused(), goesOn), done)?.over).toBe("Went wrong once, then fixed");
  });

  it("does not say that nothing was merged once the person has merged", () => {
    const merged = { ...done, mergedAt: minute(40) };
    expect(lastTrouble(linesOf(check(1), check(0)), merged)?.sentence).toBe(
      "The check failed with exit code 1.",
    );
  });
});
