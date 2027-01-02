// Whose answer is the result of a run.
import { type Step, withoutAWord, type Workflow } from "@combraton/drawing";
import type { StepState } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { resultOf } from "../src/project-work.ts";
import { takenEvents } from "../src/from-first-path.ts";
import { runView } from "../src/view.ts";
import { checked, ended, numbered, runRecord, started, workflow } from "./examples.ts";

const agent = (id: string, files: "changes" | "reads", after: readonly string[]): Step => ({
  kind: "agent",
  id,
  name: id,
  agent: "codex",
  files,
  brief: "",
  gives: "",
  after,
});
const review = (id: string, after: readonly string[]): Step => ({
  kind: "review",
  id,
  name: id,
  agent: "claude",
  files: "reads",
  brief: "",
  gives: "",
  after,
});
const check = (id: string, after: readonly string[]): Step => ({
  kind: "check",
  id,
  name: id,
  command: "npm test",
  after,
});
const question = (id: string, after: readonly string[]): Step => ({
  kind: "question",
  id,
  name: id,
  question: "Keep it?",
  answers: [
    { say: "Yes", then: "continue" },
    { say: "No", then: "end" },
  ],
  after,
});

interface Other {
  readonly loops?: Workflow["loops"];
  /** A step that is not done, or that said nothing. */
  readonly states?: Readonly<Record<string, StepState>>;
  readonly silent?: string;
}
/** The id of the step that is the result. The steps ended in the order in which they stand here. */
const of = (steps: readonly Step[], { loops = [], states = {}, silent }: Other = {}) => {
  const run = runRecord();
  const drawn = { ...workflow, steps, loops };
  const view = runView({ ...run, plan: { ...run.plan, workflow: drawn } }, []);
  const [example] = runView(run, []).steps;
  if (example === undefined) throw new Error("The example has no step.");
  const views = steps.map(({ id }, index) => ({
    ...example,
    stepId: id,
    state: states[id] ?? "done",
    line: id === silent ? withoutAWord : `${id} is done`,
    endedAt: `2026-12-24T10:0${index}:00.000Z`,
  }));
  return resultOf({ ...view, steps: views })?.stepId ?? null;
};

describe("the result of a run is the answer of", () => {
  it("the last agent, whatever checks it and asks after it", () => {
    const steps = [
      agent("read", "reads", []),
      agent("mend", "changes", ["read"]),
      check("tests", ["mend"]),
      question("keep", ["tests"]),
    ];
    // The way back is no arrow: "mend" does not come after itself.
    expect(of(steps, { loops: [{ from: "tests", backTo: "mend", max: 2 }] })).toBe("mend");
  });

  it("an agent that only read, when it comes after the one that changed files", () => {
    const steps = [
      agent("build", "changes", []),
      review("review", ["build"]),
      agent("summary", "reads", ["review"]),
    ];
    expect(of(steps, { loops: [{ from: "review", backTo: "build", max: 2 }] })).toBe("summary");
    // Without a word of the last one, or before it is done, the one before it stands.
    expect(of(steps, { silent: "summary" })).toBe("build");
    expect(of(steps, { states: { summary: "failed" } })).toBe("build");
  });

  it("the one that changed files, of two that ran beside each other", () => {
    expect(of([agent("mend", "changes", []), agent("notes", "reads", [])])).toBe("mend");
  });

  it("the one that ended last, of two readers beside each other", () => {
    expect(of([agent("one", "reads", []), agent("two", "reads", [])])).toBe("two");
  });

  it("the same one on a second path that took both over", () => {
    const steps = [
      agent("one", "reads", []),
      agent("two", "reads", []),
      check("tests", ["one", "two"]),
    ];
    const run = runRecord();
    const plan = { ...run.plan, workflow: { ...workflow, steps, loops: [] } };
    const events = numbered([
      started("one"),
      started("two"),
      ended("one"),
      ended("two"),
      started("tests"),
      checked(0, ""),
    ]);
    const kept = ["one", "two"];
    const second = {
      ...plan,
      reused: kept.map((stepId) => ({ stepId, result: "", said: "", chatId: null })),
      taken: { files: { folder: "/runs/1", ref: "a" }, events: takenEvents(events, [], kept) },
    };
    expect(resultOf(runView({ ...run, plan }, events))?.stepId).toBe("two");
    const { steps: views, ...view } = runView({ ...run, path: "second", plan: second }, []);
    expect(resultOf({ ...view, steps: views })).toMatchObject({ stepId: "two", reused: true });
    // Nothing of it happened on this path.
    expect(views[1]).toMatchObject({ startedAt: null, endedAt: null });
  });

  it("nobody, when no agent ended with something to say", () => {
    expect(of([review("review", []), check("tests", [])])).toBeNull();
    expect(of([agent("read", "reads", [])], { states: { read: "stopped" } })).toBeNull();
  });
});
