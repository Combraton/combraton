// oxlint-disable effecttsgo/global-date -- Plain examples with no Effect runtime.
import type { Step, Workflow } from "@combraton/drawing";
import type { RunView, StepView, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { runAt, step } from "../../examples/story.ts";
import { works } from "../../examples/works.ts";
import { countsOf, firstLine, removedStep, spentWords, stillWorking } from "./run-words.ts";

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
    // It stands there like a title.
    expect(countsOf(only(["check"]), null)).toBe("No agent, 1 check");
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

describe("the first line of the bar during a run", () => {
  const build = { stepId: "build", words: "“Build the retry queue”" };
  const tests = { stepId: "tests", words: "“Notification tests”" };
  const readers = [
    { stepId: "read", words: "“Read how sending works”" },
    { stepId: "errors", words: "“Look at sending errors”" },
  ];

  it("is the run's own sentence, and the link to the one step that works", () => {
    const works = runAt("Codex is working on it.", [step("build", "working")]);
    expect(firstLine(works)).toEqual({
      words: "",
      links: [{ stepId: "build", words: "Codex is working on it." }],
    });
    const command = runAt("The command is running.", [step("tests", "working")]);
    expect(firstLine(command).links).toEqual([
      { stepId: "tests", words: "The command is running." },
    ]);
    const again = runOf("second-round");
    expect(firstLine(again).links).toEqual([{ stepId: "build", words: again.now }]);
  });

  it("counts agents that begin side by side, and leads to each of them", () => {
    expect(firstLine(runOf("running"))).toEqual({
      words: "2 agents working:",
      spoken: "Claude Code and Codex read at the same time.",
      links: readers,
    });
  });

  it("keeps the run's own sentence beside the links where that says more", () => {
    const again = withSteps([step("read", "working", { round: 2 }), step("errors", "working")]);
    expect(firstLine(again)).toEqual({ words: again.now, links: readers });
    const alsoCheck = withSteps([step("build", "working"), step("tests", "working")]);
    expect(firstLine(alsoCheck)).toEqual({ words: alsoCheck.now, links: [build, tests] });
  });

  it("leads to the step that asks first, and beside it to who still works", () => {
    const run = runOf("question");
    expect(firstLine(run).links).toEqual([{ stepId: "window", words: run.now }]);
    expect(stillWorking(run)).toBeNull();
    expect(stillWorking(runOf("running"))).toBeNull();
    const both = { ...run, steps: [step("errors", "working"), step("window", "needsYou")] };
    expect(firstLine(both).links).toEqual([{ stepId: "window", words: run.now }]);
    expect(stillWorking(both)).toEqual({ words: "Still working:", links: readers.slice(1) });
  });

  it("gives each step that asks its own link, in the order in which they asked", () => {
    const run = runOf("question");
    const [first] = run.requests;
    if (!first) throw new Error("Nothing is asked.");
    const asks = { ...first, requestId: "later", stepId: "read" };
    const both = {
      ...run,
      now: "2 things wait for you.",
      requests: [first, asks],
      steps: [step("read", "needsYou"), step("window", "needsYou")],
    };
    const window = run.workflow.steps.find(({ id }) => id === "window");
    expect(firstLine(both)).toEqual({
      words: "2 things wait for you:",
      links: [{ stepId: "window", words: `“${window?.name}”` }, readers[0]],
    });
  });

  it("names the step at which the run is paused, and of a check that it failed", () => {
    expect(firstLine(runOf("failed"))).toEqual({
      words: "Paused.",
      links: [{ ...tests, words: `${tests.words} failed.` }],
    });
    const other = {
      ...runOf("stopped"),
      steps: [step("build", "stopped"), step("read", "working")],
    };
    expect(firstLine(other)).toEqual({ words: "Paused at", links: [build] });
    expect(stillWorking(other)?.links).toEqual(readers.slice(0, 1));
  });

  it("leads nowhere while no step is meant", () => {
    expect(firstLine(runOf("prepare-failed"))).toEqual({ words: "Paused", links: [] });
    const next = runAt("The next step starts.", [step("build", "waiting")]);
    expect(firstLine(next)).toEqual({ words: "The next step starts.", links: [] });
  });

  it("shows the signs in a name that nobody could see", () => {
    const run = withSteps([step("read", "working"), step("errors", "working")]);
    const steps = run.workflow.steps.map((one) => ({ ...one, name: "a\u202Eb" }));
    const hidden = { ...run, workflow: { ...run.workflow, steps } };
    expect(firstLine(hidden).links[0]?.words).toBe("“a<U+202E>b”");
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

  it("counts every round and try that the server added up, so that the time never goes down", () => {
    const worked = (milliseconds: number, since: string | null = null) => ({
      worked: { milliseconds, since },
    });
    const says = (change: Partial<StepView>) =>
      spentWords(withSteps([{ ...ended("read", 0, 40, { cost: null }), ...change }]), now);
    expect(says(worked(20_000))).toBe("20s of agent time");
    // It works again, and its own clock began anew.
    const again = { state: "working", startedAt: at(80), endedAt: null, round: 2 } as const;
    expect(says({ ...again, ...worked(20_000, at(80)) })).toBe("40s of agent time");
    const waits = { state: "waiting", startedAt: null, endedAt: null, round: 0 } as const;
    expect(says({ ...waits, ...worked(20_000) })).toBe("20s of agent time");
    // Nobody can read since when it works now.
    expect(says({ ...again, ...worked(20_000, "nothing") })).toBe("At least 20s of agent time");
  });

  it("says at least when the app was closed while an agent worked", () => {
    const worked = { milliseconds: 20_000, since: null, atLeast: true };
    const lost = ended("read", 0, 40, { cost: null, worked });
    expect(spentWords(withSteps([lost]), now)).toBe("At least 20s of agent time");
    // It stays so after the agent works again.
    const again = { ...lost, worked: { ...worked, since: at(80) } };
    expect(spentWords(withSteps([again]), now)).toBe("At least 40s of agent time");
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
