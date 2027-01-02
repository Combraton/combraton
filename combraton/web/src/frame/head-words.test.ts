import { rowsOf, type Workflow } from "@combraton/drawing";
import type { RunView, StepView, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import { layoutOf } from "../drawing/places.ts";
import { dotTones, headWords, stepPlace } from "./head-words.ts";

const example = (name: string): WorkView => {
  const work = works.get(name);
  if (!work) throw new Error(`There is no example "${name}".`);
  return work;
};
const running = example("running");
const [run] = running.runs;
if (!run) throw new Error("The example has no run.");

const inState = (states: Readonly<Record<string, StepView["state"]>>): RunView => ({
  ...run,
  steps: run.steps.map((step) => ({ ...step, state: states[step.stepId] ?? "waiting" })),
});
const noRequests = { pause: null, requests: [] };
const noOne = { ...run, ...noRequests };
const now = Date.parse("2026-12-24T10:01:20.000Z");
const wordsOf = (of: RunView | null, work = running) => headWords(work, of, now);

// A drawing of `count` steps that are done up to `done`.
const long = (count: number, done: number, over: Partial<RunView> = {}): RunView => {
  const [step] = run.workflow.steps;
  const [view] = run.steps;
  if (!step || !view) throw new Error("The example has no step.");
  const ids = Array.from({ length: count }, (_, at) => `step-${at}`);
  return {
    ...noOne,
    workflow: { ...run.workflow, steps: ids.map((id) => ({ ...step, id })) },
    steps: ids.map((stepId, at) => ({
      ...view,
      stepId,
      state: at < done ? "done" : at === done ? "working" : "waiting",
    })),
    ...over,
  };
};

describe("the place of a step", () => {
  it("counts through the drawing as it is read, and not as it was saved", () => {
    const { workflow } = run;
    const [first, second] = rowsOf(workflow).flat();
    const all = workflow.steps.length;
    const turned = { ...workflow, steps: workflow.steps.toReversed() };
    expect(stepPlace(workflow, first ?? "")).toBe(`Step 1 of ${all}`);
    expect(stepPlace(workflow, second ?? "")).toBe(`Step 2 of ${all}`);
    // The last row is below them in any order.
    const last = rowsOf(workflow).at(-1)?.at(-1) ?? "";
    expect(stepPlace(workflow, last)).toBe(`Step ${all} of ${all}`);
    expect(stepPlace(turned, last)).toBe(`Step ${all} of ${all}`);
  });

  // Under "read" and "errors" stand two more, each below its own. They were saved the other way round.
  it("is the same in the line over a large drawing, in the head and in the dots", () => {
    const { workflow } = run;
    const [read, errors, plan, asks] = workflow.steps;
    const steps = [
      read!,
      errors!,
      { ...plan!, id: "of-errors", after: ["errors"] },
      { ...asks!, id: "of-read", after: ["read"] },
    ];
    const drawing: Workflow = { ...workflow, loops: [], steps };
    for (const free of [null, "of-read", "read"]) {
      const places = new Map(
        free === null ? [] : [[free, { x: 900, y: 700, free: true }] as const],
      );
      const { order } = layoutOf(drawing, new Map(), 1, places);
      const line = order.map((_, at) => `Step ${at + 1} of ${steps.length}`);
      expect(order.map((id) => stepPlace(drawing, id))).toEqual(line);
      expect(order.indexOf("of-read")).toBe(2);
    }
    const work = { ...running, runs: [], state: "draft", problems: [], workflow: drawing } as const;
    expect(dotTones(work, null)).toEqual([null, null, "needsYou", null]);
  });

  it("says that there is only one, and nothing of a step that is not there", () => {
    const one = long(1, 0).workflow;
    expect(stepPlace(one, "step-0")).toBe("The only step");
    expect(stepPlace(one, "gone")).toBeNull();
  });
});

describe("the dot of each step", () => {
  const ranAs = (change: Partial<StepView>): RunView => ({
    ...noOne,
    steps: run.steps.map((step) => ({ ...step, ...change })),
  });

  it("tells one that has not begun from one that is done, as the cards do", () => {
    const { steps } = run.workflow;
    expect(steps.map(({ kind }) => kind)).toEqual([
      "agent",
      "agent",
      "agent",
      "question",
      "agent",
      "review",
      "check",
    ]);
    const inTheMiddle = { read: "done", errors: "stopped", plan: "working" } as const;
    expect(dotTones(running, { ...inState(inTheMiddle), ...noRequests })).toEqual([
      "quiet",
      "stopped",
      "working",
      "needsYou",
      null,
      null,
      null,
    ]);
    expect(dotTones(example("draft"), null)).toEqual([
      null,
      null,
      null,
      "needsYou",
      null,
      null,
      null,
    ]);
  });

  it("is green only for a command that passed here", () => {
    const passed = dotTones(running, ranAs({ state: "done", proved: true, reused: false }));
    expect(passed.at(-1)).toBe("proved");
    const taken = dotTones(running, ranAs({ state: "done", proved: true, reused: true }));
    expect(new Set(taken)).toEqual(new Set(["quiet"]));
  });

  it("says that a question will not come any more once the run is over", () => {
    const over = { ...inState({ read: "done" }), endedAt: run.startedAt };
    expect(dotTones(running, over).slice(0, 4)).toEqual(["quiet", null, null, null]);
  });
});

describe("the words under “The whole workflow”", () => {
  it("say of a draft how long it is", () => {
    const draft = example("draft");
    expect(wordsOf(null, draft)).toBe(`Draft, ${draft.workflow?.steps.length} steps`);
    expect(wordsOf(null, example("one-step"))).toBe("Draft, 1 step");
  });

  it("say how long an agent has been drawing, and that nothing came of it", () => {
    const drawnBy = {
      agent: "claude",
      isDrawing: true,
      chatId: null,
      startedAt: "2026-12-24T10:00:00.000Z",
    } as const;
    const drawing = { ...example("draft"), state: "drawing" as const, drawnBy };
    expect(wordsOf(null, drawing)).toBe("Being drawn, 1m 20s");
    expect(wordsOf(null, { ...drawing, state: "couldNotDraw" })).toBe("Could not be drawn");
  });

  it("name the one that works, and count several", () => {
    const [one, two] = run.workflow.steps.filter(({ kind }) => kind === "agent");
    if (!one || !two) throw new Error("The example has too few agents.");
    const working = (ids: readonly string[]) =>
      inState(Object.fromEntries(ids.map((id) => [id, "working"])));
    expect(wordsOf({ ...working([one.id]), pause: null, requests: [] })).toBe(
      `“${one.name}” is working`,
    );
    expect(wordsOf({ ...working([one.id, two.id]), pause: null, requests: [] })).toBe(
      "2 agents working",
    );
  });

  it("say of the only step that there is one", () => {
    const only = long(1, 0);
    const steps = only.steps.map((step) => ({ ...step, state: "working" as const }));
    expect(wordsOf({ ...only, steps })).toBe("1 agent working, 1 step");
  });

  it("say first what waits for the person", () => {
    const asks = example("question").runs[0];
    if (!asks) throw new Error("The example has no run.");
    expect(wordsOf(asks)).toBe("Waits for your answer");
    const paused = example("signed-out").runs[0];
    if (!paused) throw new Error("The example has no run.");
    expect(wordsOf(paused)).toBe("Paused");
  });

  it("count the steps from eleven on, and at the end", () => {
    expect(wordsOf(long(20, 9))).toBe("9 of 20 steps done");
    expect(wordsOf(long(7, 7, { state: "done", endedAt: run.startedAt }))).toBe(
      "Finished, 7 of 7 steps",
    );
    expect(wordsOf(long(7, 3, { state: "ended", endedAt: run.startedAt }))).toBe(
      "Ended, 3 of 7 steps",
    );
  });
});
