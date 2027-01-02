// What a card says that the agent of its step works with: only what the agent was really started with.
import { NumberedRunEvent, type RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";

import { takenEvents } from "../src/from-first-path.ts";
import { runView } from "../src/view.ts";
import { ended, numbered, runRecord, started } from "./examples.ts";

const worksWith = { model: "claude-opus-5-6", effort: "high", fast: true };
const begins: RunEvent = {
  type: "stepStarted",
  stepId: "build",
  round: 1,
  chatId: "chat-build",
  brief: "Build it",
  filesBefore: null,
  worksWith,
};
const again = { type: "agentRestarted", stepId: "build", round: 1, chatId: "chat-2" } as const;

const build = (...events: readonly RunEvent[]) =>
  runView(runRecord(), numbered(events)).steps.find(({ stepId }) => stepId === "build");

describe("what the agent of a step works with", () => {
  it("is what it was started with, also after the step", () => {
    expect(build()).not.toHaveProperty("worksWith");
    expect(build(begins)?.worksWith).toEqual(worksWith);
    expect(build(begins, ended("build"))?.worksWith).toEqual(worksWith);
  });

  it("names the model that really worked, once its program has said so", () => {
    const other = ended("build", { workedWith: "claude-opus-5-5" });
    const now = { ...worksWith, model: "claude-opus-5-5" };
    expect(build(begins, other)?.worksWith).toEqual(now);
    expect(
      build(begins, ended("build", { outcome: "failed", workedWith: "claude-opus-5-5" })),
    ).toMatchObject({ state: "failed", worksWith: now });
    // While nobody knew what it was asked for, its program can still say what it took.
    expect(build(started("build"), other)?.worksWith).toEqual({ model: "claude-opus-5-5" });
  });

  it("is that of the last start, and forgotten when that one does not say it", () => {
    const now = { model: "claude-opus-5-5" };
    expect(build(begins, { ...again, worksWith: now })?.worksWith).toEqual(now);
    expect(build(begins, again)).not.toHaveProperty("worksWith");
    expect(build(begins, ended("build"), started("build", 2))).not.toHaveProperty("worksWith");
  });

  it("is not guessed for a run from before the app kept it", () => {
    const old = started("build");
    expect(old).not.toHaveProperty("worksWith");
    expect(build(old, ended("build"))).not.toHaveProperty("worksWith");
  });

  it("comes back from the database as it was", () => {
    const json = Schema.fromJsonString(NumberedRunEvent);
    for (const saved of numbered([begins, { ...again, worksWith }])) {
      expect(Schema.decodeSync(json)(Schema.encodeSync(json)(saved))).toEqual(saved);
    }
  });

  it("goes along to a second path that takes the step over", () => {
    const events = takenEvents(numbered([begins, ended("build")]), [], ["build"]);
    const { plan } = runRecord();
    const reused = [{ stepId: "build", result: "Built it", said: "", chatId: "chat-build" }];
    const taken = { files: { folder: "/runs/1", ref: "a" }, events };
    const second = runRecord({ path: "second", plan: { ...plan, reused, taken } });
    expect(runView(second, []).steps.find(({ stepId }) => stepId === "build")).toMatchObject({
      reused: true,
      worksWith,
    });
  });
});
