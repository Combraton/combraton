import { builtInTemplates, type Step } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";
import * as Equal from "effect/Equal";
import * as Schema from "effect/Schema";

import { bringTogether, type Drawing } from "./bring-together.ts";
import { addStepAfter, changeStep, moveEarlier, removeStep, setLoop } from "./step-edits.ts";

const [template] = builtInTemplates;
if (!template) throw new Error("There is no built-in template.");
const base: Drawing = { workflow: template.workflow, values: {} };

const idAt = ({ workflow }: Drawing, at: number) =>
  workflow.steps[at % workflow.steps.length]?.id ?? "";

const renamed = (step: Step, word: string): Step => ({ ...step, name: `${step.name} ${word}` });

// One thing a person or an agent can do to a drawing.
const Change = Schema.Struct({
  what: Schema.Literals(["name", "summary", "answer", "step", "add", "remove", "move", "loop"]),
  at: Schema.Literals([0, 1, 2, 3, 4, 5]),
  word: Schema.Literals(["a", "b", "c"]),
});
type Change = typeof Change.Type;

function changed(drawing: Drawing, { what, at, word }: Change): Drawing {
  const { workflow, values } = drawing;
  const stepId = idAt(drawing, at);
  if (what === "name") return { values, workflow: { ...workflow, name: word } };
  if (what === "summary") return { values, workflow: { ...workflow, summary: word } };
  if (what === "answer") return { workflow, values: { ...values, [`blank${at % 2}`]: word } };
  if (what === "step") {
    return { values, workflow: changeStep(workflow, stepId, (step) => renamed(step, word)) };
  }
  if (what === "add") {
    const kind = word === "a" ? "review" : word === "b" ? "check" : "question";
    return { values, workflow: addStepAfter(workflow, stepId, kind, ["claude"]).workflow };
  }
  if (what === "remove") {
    return workflow.steps.length > 1 ? { values, workflow: removeStep(workflow, stepId) } : drawing;
  }
  if (what === "move") return { values, workflow: moveEarlier(workflow, stepId) ?? workflow };
  return { values, workflow: setLoop(workflow, stepId, idAt(drawing, at + 1), 1) };
}

const after = (changes: readonly Change[]) => changes.reduce(changed, base);
const Changes = Schema.Array(Change);

const stepOf = ({ workflow }: Drawing, id: string) => workflow.steps.find((one) => one.id === id);

describe("bringing two changes of one drawing together", () => {
  it.prop("finds no clash when both did the same", [Changes], ([changes]) => {
    const same = after(changes);
    expect(bringTogether(base, same, same)).toEqual({ drawing: same, both: [] });
  });

  it.prop("takes the side that changed something", [Changes], ([changes]) => {
    const one = after(changes);
    expect(bringTogether(base, one, base)).toEqual({ drawing: one, both: [] });
    expect(bringTogether(base, base, one)).toEqual({ drawing: one, both: [] });
  });

  it.prop("loses nothing that only one side changed", [Changes, Changes], ([mine, theirs]) => {
    // The two sides stay out of each other's way: mine renames and answers, theirs does the rest.
    const left = after(mine.filter(({ what }) => what === "name" || what === "answer"));
    const right = after(theirs.filter(({ what }) => what !== "name" && what !== "answer"));
    const { drawing, both } = bringTogether(base, left, right);
    expect(both).toEqual([]);
    expect(drawing.workflow.name).toBe(left.workflow.name);
    expect(drawing.values).toEqual(left.values);
    expect(drawing.workflow.summary).toBe(right.workflow.summary);
    // Steps, their names and what was taken out are as theirs has them.
    expect(drawing.workflow.steps).toEqual(right.workflow.steps);
    expect(new Set(drawing.workflow.loops)).toEqual(new Set(right.workflow.loops));
  });

  it.prop(
    "leaves every step and no broken arrow, whatever both did",
    [Changes, Changes],
    ([mine, theirs]) => {
      const left = after(mine);
      const right = after(theirs);
      const { drawing } = bringTogether(base, left, right);
      const ids = drawing.workflow.steps.map(({ id }) => id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const step of drawing.workflow.steps) {
        for (const id of step.after) expect(ids).toContain(id);
      }
      for (const { from, backTo } of drawing.workflow.loops) {
        expect(ids).toContain(from);
        expect(ids).toContain(backTo);
      }
    },
  );
});

const brief = (drawing: Drawing, text: string): Drawing => ({
  ...drawing,
  workflow: changeStep(drawing.workflow, "build", (step) =>
    step.kind === "agent" ? { ...step, brief: text } : step,
  ),
});
const without = (drawing: Drawing, stepId: string): Drawing => ({
  ...drawing,
  workflow: removeStep(drawing.workflow, stepId),
});

describe("what both changed", () => {
  it("keeps mine and names the field", () => {
    const mine = brief(base, "Mine");
    const theirs = brief(base, "Theirs");
    expect(bringTogether(base, mine, theirs)).toEqual({
      drawing: mine,
      both: [{ of: "step", stepId: "build", field: "brief" }],
    });
  });

  it("names a step that the other side removed while I changed it, and keeps mine", () => {
    const mine = brief(base, "Mine");
    const { drawing, both } = bringTogether(base, mine, without(base, "build"));
    expect(stepOf(drawing, "build")).toEqual(stepOf(mine, "build"));
    expect(both).toEqual([{ of: "removed", stepId: "build", by: "theirs" }]);
  });

  it("removes a step that the other side did not touch, without a word", () => {
    const mine = { ...base, values: { what: "x" } };
    const { drawing, both } = bringTogether(base, mine, without(base, "build"));
    expect(stepOf(drawing, "build")).toBeUndefined();
    expect(both).toEqual([]);
  });

  it("keeps both steps when two sides add a different one in the same place of the list", () => {
    const [first] = base.workflow.steps;
    if (!first) throw new Error("The template has no step.");
    const add = (kind: "check" | "question") => ({
      ...base,
      workflow: addStepAfter(base.workflow, first.id, kind, ["claude"]).workflow,
    });
    const { drawing } = bringTogether(base, add("check"), add("question"));
    const kinds = drawing.workflow.steps.map(({ kind }) => kind);
    expect(drawing.workflow.steps).toHaveLength(base.workflow.steps.length + 2);
    expect(kinds).toContain("question");
    expect(Equal.equals(drawing, add("check"))).toBe(false);
  });
});
