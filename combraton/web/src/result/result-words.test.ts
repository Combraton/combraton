import { describe, expect, it } from "@effect/vitest";

import { runAt, step } from "../../examples/story.ts";
import { endedWords, lastChatOf } from "./result-words.ts";

const times = { startedAt: "2026-12-24T10:00:00.000Z", endedAt: null };

describe("the chat that a result without an answer leads to", () => {
  it("is that of the agent that worked last, with the name of its step", () => {
    const run = runAt("Finished.", [step("tests", "done")]);
    expect(lastChatOf(run)).toEqual({ stepId: "review", name: "Review the change" });
  });

  it("is that of an agent that was stopped at work, too", () => {
    const run = runAt("You ended this run.", [
      step("build", "stopped", { ...times, startedAt: "2026-12-24T10:16:00.000Z" }),
    ]);
    expect(lastChatOf(run)).toEqual({ stepId: "build", name: "Build the retry queue" });
  });

  it("is nobody's where no agent had a chat", () => {
    expect(lastChatOf(runAt("You ended this run.", [step("read", "waiting")]))).toBeNull();
  });
});

describe("the first words of a result", () => {
  it("say of a run that was ended that it did not get to its end", () => {
    const run = runAt("You ended this run.", [step("build", "stopped")], { state: "ended" });
    expect(endedWords(run)).toBe(
      "You ended this run. It did not get to its end, and what stands here is from before that.",
    );
  });

  const failed = [step("tests", "failed", { line: "2 of 38 tests failed." })];

  it("say of a step that failed both that it did, and who ended the run then", () => {
    const run = runAt("You ended this run.", failed, { state: "ended" });
    expect(endedWords(run)).toBe(
      "“Notification tests” failed, and you ended the run. What stands here is from before that.",
    );
  });

  it("keep the words of the server where not the person ended it", () => {
    const now = "After 2 hours the schedule ended this run.";
    const run = runAt(now, failed, { state: "ended" });
    expect(endedWords(run)).toBe(
      `“Notification tests” failed. ${now} What stands here is from before that.`,
    );
  });

  it("do not speak of a failure that the work went on after", () => {
    const steps = [step("plan", "failed"), step("window", "done"), step("build", "stopped")];
    expect(endedWords(runAt("You ended this run.", steps, { state: "ended" }))).toMatch(
      /^You ended this run\. It did not get to its end/,
    );
  });

  it("say only that it ended when every step was done", () => {
    const run = runAt("You ended this run.", [], { state: "ended" });
    expect(endedWords(run)).toBe("You ended this run.");
  });

  it("are not needed for a run that finished", () => {
    expect(endedWords(runAt("Finished.", [], { state: "done" }))).toBeNull();
  });
});
