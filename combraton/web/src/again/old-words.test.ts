import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import type { Drawing } from "../edit/drawing-store.ts";
import { oldWords, takenOverWords } from "./old-words.ts";

function example(name: string): WorkView & Drawing {
  const work = works.get(name);
  if (!work?.workflow) throw new Error(`There is no drawing "${name}".`);
  return { ...work, workflow: work.workflow };
}
const [old, copy] = [example("copied"), example("copy")];
const stepsOf = (work: WorkView, drawing: Drawing, from: WorkView) => [
  ...new Set(oldWords(work, drawing, from).map(({ stepId }) => stepId)),
];
const withStep = (id: string, change: object): Drawing => ({
  ...copy,
  workflow: {
    ...copy.workflow,
    steps: copy.workflow.steps.map((step) => (step.id === id ? { ...step, ...change } : step)),
  },
});

describe("the words of the old goal", () => {
  it("are those of agents and reviews, with the answers in them", () => {
    expect(stepsOf(copy, copy, old)).toEqual(["read", "errors", "plan", "build", "review"]);
    expect(oldWords(copy, copy, old)[0]?.text).toMatch(/Read only src\/notify\.$/);
  });

  it("are gone from a step whose brief or whose result was changed, and not by another model", () => {
    const rest = ["read", "errors", "plan", "review"];
    expect(stepsOf(copy, withStep("build", { brief: "Another." }), old)).toEqual(rest);
    expect(stepsOf(copy, withStep("build", { gives: "another" }), old)).toEqual(rest);
    expect(stepsOf(copy, withStep("build", { model: "opus" }), old)).toHaveLength(5);
  });

  it("are none where the goal is the same", () => {
    expect(oldWords({ ...copy, goal: ` ${old.goal}\n` }, copy, old)).toEqual([]);
  });

  it("are none in what a template wrote for any goal", () => {
    const origin = { kind: "template", templateId: "t", name: "Fix a bug" } as const;
    expect(oldWords(copy, copy, { ...old, origin })).toEqual([]);
    // A copy of such a copy: its goal still stands in the first blank.
    expect(oldWords(copy, copy, { ...old, goal: "src/notify" })).toEqual([]);
  });
});

describe("the answers", () => {
  it("are said to be taken over only as far as they are", () => {
    expect(takenOverWords(copy, old)).toBe("Taken over from the old work");
    expect(takenOverWords({ ...copy, values: { folder: "src/refunds" } }, old)).toBeNull();
    const second = { id: "command", ask: "Which command?", example: "npm test" };
    const workflow = { ...copy.workflow, blanks: [...copy.workflow.blanks, second] };
    const both = { workflow, values: { ...copy.values, command: "npm test" } };
    expect(takenOverWords(both, old)).toBe("1 of 2 taken over from the old work");
  });
});
