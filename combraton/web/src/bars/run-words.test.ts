// oxlint-disable effecttsgo/global-date -- Plain examples with no Effect runtime.
import type { Step, Workflow } from "@combraton/drawing";
import type { RunView, StepView, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { step } from "../../examples/story.ts";
import { works } from "../../examples/works.ts";
import {
  countsOf,
  drawnBy,
  firstLine,
  removedStep,
  spentWords,
  workingWords,
} from "./run-words.ts";

function example(name: string): WorkView {
  const work = works.get(name);
  if (!work) throw new Error(`There is no example "${name}".`);
  return work;
}
function runOf(name: string): RunView {
  const run = example(name).runs.at(-1);
  if (!run) throw new Error(`The example "${name}" has not run.`);
  return run;
}
const withSteps = (steps: readonly StepView[]): RunView => ({ ...runOf("running"), steps });
const at = (seconds: number) => new Date(Date.UTC(2026, 11, 24, 10, 0, seconds)).toISOString();
const now = Date.parse(at(100));

describe("what a draft holds", () => {
  const { workflow } = example("draft");
  if (!workflow) throw new Error("The draft has no drawing.");

  it("counts agents, checks and the places where it stops", () => {
    expect(countsOf(workflow, null)).toBe("5 agents, 1 check, stops 1 time for you");
  });

  it("says that nothing checks, and nothing of stops where there are none", () => {
    const only = (kinds: readonly Step["kind"][]): Workflow => ({
      ...workflow,
      steps: workflow.steps.filter(({ kind }) => kinds.includes(kind)),
    });
    expect(countsOf(only(["agent"]), null)).toBe("4 agents, no check");
    expect(countsOf(only(["review"]), null)).toBe("1 agent, no check");
    expect(countsOf(only(["check"]), null)).toBe("no agent, 1 check");
    const two = { ...workflow, steps: workflow.steps.map((one) => ({ ...one })) };
    const question = two.steps.find(({ kind }) => kind === "question");
    if (!question) throw new Error("The draft asks nothing.");
    const twice = { ...two, steps: [...two.steps, { ...question, id: "again" }] };
    expect(countsOf(twice, null)).toBe("5 agents, 1 check, stops 2 times for you");
  });

  it("leaves out the chat that is done already", () => {
    expect(countsOf(workflow, "read")).toBe("4 agents, 1 check, stops 1 time for you");
  });
});

describe("who made the drawing", () => {
  const by = (change: Partial<WorkView>) => drawnBy({ ...example("draft"), ...change });

  it("names the one that really did", () => {
    expect(by({ origin: { kind: "agent", agent: "codex" } })).toBe("Drawn by Codex.");
    expect(by({ origin: { kind: "person" } })).toBe("Drawn by you.");
    expect(by({ origin: { kind: "chat", chatId: "c" } })).toBe("Made from your chat.");
    expect(by({ origin: { kind: "template", templateId: "t", name: "Fix a bug" } })).toBe(
      "From the template “Fix a bug”.",
    );
  });

  it("tells of the first drawing only that the checker sent it back", () => {
    expect(by({ sentBack: 1 })).toBe("Drawn by Claude Code. The checker sent it back once.");
    expect(by({ sentBack: 2 })).toBe("Drawn by Claude Code. The checker sent it back twice.");
    // The number then belongs to a change that came later, or that failed.
    expect(by({ sentBack: 2, lastChange: "Codex reviews too." })).toBe("Drawn by Claude Code.");
    expect(by({ sentBack: 1, origin: { kind: "person" } })).toBe("Drawn by you.");
  });
});

describe("the first line of the bar during a run", () => {
  it("counts agents that work side by side", () => {
    expect(firstLine(runOf("running"))).toBe("2 agents working");
  });

  it("is the run's own sentence where that says more", () => {
    expect(firstLine(runOf("second-round"))).toBe(
      "The tests failed. Codex fixes it, round 2 of 3.",
    );
    expect(firstLine(runOf("question"))).toBe("Waiting for your answer: how long to try.");
    const again = withSteps([step("read", "working", { round: 2 }), step("errors", "working")]);
    expect(firstLine(again)).toBe(again.now);
    const alsoCheck = withSteps([step("read", "working"), step("tests", "working")]);
    expect(firstLine(alsoCheck)).toBe(alsoCheck.now);
  });

  it("says Paused, because the strip says why", () => {
    expect(firstLine(runOf("failed"))).toBe("Paused");
  });

  it("tells who still works while something waits for the person", () => {
    const run = {
      ...runOf("question"),
      steps: [step("read", "working"), step("window", "needsYou")],
    };
    expect(workingWords(run)).toBe("1 agent working.");
    expect(workingWords(runOf("question"))).toBeNull();
    expect(workingWords(runOf("running"))).toBeNull();
  });
});

describe("time and cost", () => {
  const ended = (id: string, from: number, to: number, change: Partial<StepView> = {}) =>
    step(id, "done", { startedAt: at(from), endedAt: at(to), cost: 0.25, ...change });

  it("adds the time of agents only, up to now for one that works", () => {
    const run = withSteps([
      ended("read", 0, 40),
      step("errors", "working", { startedAt: at(20) }),
      ended("window", 0, 90, { cost: null }),
      ended("tests", 0, 90, { cost: null }),
      step("build", "waiting"),
    ]);
    // The one at work has not told its cost yet.
    expect(spentWords(run, now)).toBe("2m of agent time, at least $0.25");
  });

  it("says at least when an agent does not tell its cost", () => {
    const run = withSteps([ended("read", 0, 40), ended("errors", 0, 20, { cost: null })]);
    expect(spentWords(run, now)).toBe("1m of agent time, at least $0.25");
    const all = withSteps([ended("read", 0, 40), ended("errors", 0, 20)]);
    expect(spentWords(all, now)).toBe("1m of agent time, $0.50");
  });

  it("says only the time when nobody tells a cost", () => {
    expect(spentWords(withSteps([ended("read", 0, 40, { cost: null })]), now)).toBe(
      "40s of agent time",
    );
  });

  it("says at least when an agent worked more than one round, because only the last is known", () => {
    expect(spentWords(withSteps([ended("read", 0, 40, { round: 2 })]), now)).toBe(
      "At least 40s of agent time, $0.25",
    );
  });

  it("does not go on counting for a step that was cut off without an end", () => {
    const cutOff = step("errors", "stopped", { startedAt: at(0), endedAt: null });
    const run = withSteps([ended("read", 0, 40), cutOff]);
    expect(spentWords(run, now)).toBe("At least 40s of agent time, at least $0.25");
  });

  it("never leaves out what was paid before the work was sent back", () => {
    const before = [ended("read", 0, 60), ended("errors", 0, 30)];
    expect(spentWords(withSteps(before), now)).toBe("1m 30s of agent time, $0.50");
    // As the server leaves a step that waits to be done again: its times are gone, its cost stays.
    const waits = { state: "waiting", startedAt: null, endedAt: null } as const;
    const [read, errors] = before.map((one) => ({ ...one, round: 1 }));
    if (!read || !errors) throw new Error("There are no steps.");
    const back = withSteps([{ ...read, ...waits }, errors]);
    expect(spentWords(back, now)).toBe("At least 30s of agent time, $0.50");
    const all = withSteps([
      { ...read, ...waits },
      { ...errors, ...waits },
    ]);
    expect(spentWords(all, now)).toBe("$0.50 for the agents");
    // In its second round, what it costs now is not told yet.
    const again = {
      ...read,
      state: "working",
      round: 2,
      startedAt: at(90),
      endedAt: null,
    } as const;
    expect(spentWords(withSteps([again, errors]), now)).toBe(
      "At least 40s of agent time, at least $0.50",
    );
  });

  it("counts nothing that was taken over, and says nothing before an agent began", () => {
    expect(spentWords(withSteps([ended("read", 0, 40, { reused: true })]), now)).toBeNull();
    expect(spentWords(withSteps([step("read", "waiting")]), now)).toBeNull();
  });

  it("never rounds a cost down to nothing", () => {
    expect(spentWords(withSteps([ended("read", 0, 40, { cost: 0.002 })]), now)).toBe(
      "40s of agent time, less than $0.01",
    );
  });
});

describe("the step that was just removed", () => {
  const { workflow, values } = example("draft");
  if (!workflow) throw new Error("The draft has no drawing.");
  const before = { workflow, values };
  const without = {
    values,
    workflow: { ...workflow, steps: workflow.steps.filter(({ id }) => id !== "review") },
  };

  it("is known from the last change, and only when one went and none came", () => {
    expect(removedStep({ before, after: without })).toBe(true);
    expect(removedStep({ before: without, after: before })).toBe(false);
    expect(removedStep({ before, after: before })).toBe(false);
    expect(removedStep(undefined)).toBe(false);
  });
});
