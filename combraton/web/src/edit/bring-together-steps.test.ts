import type { Step, Workflow } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";

import { bringTogether, type Drawing, loopsGone } from "./bring-together.ts";
import { agreedOn, copyPart, takenFrom } from "./clash.ts";
import { removeStep } from "./step-edits.ts";

const step = (id: string, after: string[], name = id.toUpperCase()): Step => ({
  kind: "agent",
  id,
  name,
  after,
  agent: "claude",
  brief: `Do ${id}`,
  gives: "",
  files: "changes",
});

const drawing = (steps: Step[], loops: Workflow["loops"] = []): Drawing => ({
  workflow: {
    format: "combraton.workflow/1",
    name: "Name",
    summary: "",
    useWhen: "",
    blanks: [],
    steps,
    loops,
  },
  values: {},
});

const arrows = ({ workflow }: Drawing) =>
  Object.fromEntries(workflow.steps.map(({ id, after }) => [id, after]));

const a = step("a", []);
const b = step("b", ["a"]);
const rebriefed = { ...b, brief: "Mine" } as Step;

describe("arrows after both changed", () => {
  const base = drawing([a, b, step("c", ["a"]), step("d", ["b", "c"])]);
  const mine = drawing([a, rebriefed, step("c", ["a"]), step("d", ["b", "c"])]);
  const theirs = drawing([a, step("d", ["a"])]);

  it("never lead to a step that is gone, also after Put it back", () => {
    const merged = bringTogether(base, mine, theirs);
    expect(arrows(merged.drawing)).toEqual({ a: [], b: ["a"], d: ["b", "a"] });
    const [removed] = merged.both;
    if (!removed) throw new Error("Nothing to decide.");
    const kept = copyPart(agreedOn(base, theirs, merged.both), theirs, removed);
    expect(arrows(bringTogether(kept, merged.drawing, theirs).drawing)).toEqual(
      arrows(merged.drawing),
    );
    expect(arrows(takenFrom(merged.drawing, theirs, removed))).toEqual({ a: [], d: ["a"] });
  });

  it("do not go round in a circle that both made, without saying so", () => {
    const start = drawing([a, b, step("c", ["a"])]);
    const own = drawing([a, step("b", ["c"]), step("c", ["a"])]);
    const other = drawing([a, b, step("c", ["b"])]);
    const merged = bringTogether(start, own, other);
    expect(merged.both).toEqual([{ of: "arrows", stepIds: ["b", "c"] }]);
    expect(arrows(merged.drawing)).toEqual(arrows(own));
    const [circle] = merged.both;
    if (!circle) throw new Error("Nothing to decide.");
    expect(arrows(takenFrom(merged.drawing, other, circle))).toEqual(arrows(other));
  });

  it("say which loop of mine went with a step that they took out", () => {
    const start = drawing([a, b, step("review", ["b"])]);
    const own = drawing(start.workflow.steps.slice(), [{ from: "review", backTo: "b", max: 2 }]);
    const other = { ...start, workflow: removeStep(start.workflow, "b") };
    const result = bringTogether(start, own, other).drawing;
    expect(result.workflow.loops).toEqual([]);
    expect(loopsGone(start, own, other, result)).toEqual(own.workflow.loops);
    expect(loopsGone(start, start, other, other)).toEqual([]);
  });
});

describe("two steps, of which each side takes out another one", () => {
  it("do not leave a drawing without a step, without saying so", () => {
    const base = drawing([a, b]);
    const mine = { ...base, workflow: removeStep(base.workflow, "a") };
    const theirs = { ...base, workflow: removeStep(base.workflow, "b") };
    const merged = bringTogether(base, mine, theirs);
    expect(merged.drawing.workflow.steps.map(({ id }) => id)).toEqual(["b"]);
    expect(merged.both).toEqual([{ of: "removed", stepId: "b", by: "theirs" }]);
    const [removed] = merged.both;
    if (!removed) throw new Error("Nothing to decide.");
    expect(takenFrom(merged.drawing, theirs, removed).workflow.steps).toEqual([]);
  });
});

describe("two new steps with one id", () => {
  const base = drawing([a, b]);
  const added = (after: string, name = "New step") => step("agent", [after], name);
  const mine = drawing([a, b, added("a")]);
  const theirs = drawing([a, b, added("b")]);

  it("stay two, each with its own name", () => {
    const { workflow } = bringTogether(base, mine, theirs).drawing;
    expect(workflow.steps.map(({ id, name }) => [id, name])).toEqual(
      expect.arrayContaining([
        ["agent", "New step"],
        ["agent_2", "New step 2"],
      ]),
    );
  });

  it("are one when theirs is the one that I sent", () => {
    const typedOn = drawing([a, b, { ...added("a"), brief: "Typed on" } as Step]);
    const news = drawing([a, b, added("a")]);
    const { drawing: merged, both } = bringTogether(base, typedOn, news, [mine]);
    expect(merged.workflow.steps.map(({ id }) => id).toSorted()).toEqual(["a", "agent", "b"]);
    expect(both).toEqual([]);
    expect(merged.workflow.steps.find(({ id }) => id === "agent")).toMatchObject({
      brief: "Typed on",
    });
  });

  it("gives the second review a free name", () => {
    const review = (id: string, after: string) => step(id, [after], "Review the change");
    const merged = bringTogether(
      base,
      drawing([a, b, review("review", "a")]),
      drawing([a, b, review("review_9", "b")]),
    );
    expect(merged.drawing.workflow.steps.map(({ name }) => name).toSorted()).toEqual([
      "A",
      "B",
      "Review the change",
      "Review the change 2",
    ]);
  });
});
