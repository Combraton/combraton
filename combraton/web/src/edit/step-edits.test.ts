import { builtInTemplates, checkWorkflow, describeChange, type Workflow } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";

import {
  addStepAfter,
  laterSteps,
  moveEarlier,
  moveLater,
  removeStep,
  setLoop,
} from "./step-edits.ts";

const [template] = builtInTemplates;
if (!template) throw new Error("There is no built-in template.");
const drawing = template.workflow;
const chain = (workflow: Workflow) => workflow.steps.map(({ id, after }) => `${id}<${after}`);
const mustFix = (workflow: Workflow) =>
  checkWorkflow(workflow, "person")
    .problems.filter(({ level }) => level === "mustFix")
    .map(({ text }) => text);

describe("adding a step", () => {
  it("puts a review by another agent between a step and what waited for it", () => {
    const { workflow, stepId } = addStepAfter(drawing, "build", "review", ["claude", "codex"]);
    expect(stepId).toBe("review_2");
    expect(chain(workflow).slice(0, 3)).toEqual(["build<", "review_2<build", "review<review_2"]);
    const added = workflow.steps[1];
    expect(added?.kind === "review" && added.agent).toBe("codex");
    expect(workflow.loops).toContainEqual({ from: "review_2", backTo: "build", max: 2 });
    // Nothing is left to mend: a review can be added with one press.
    expect(mustFix(workflow)).toEqual([]);
  });

  it("asks for what only the person can say: the brief and the command", () => {
    expect(mustFix(addStepAfter(drawing, "review", "agent", []).workflow)).toContain(
      '"New step" has no brief.',
    );
    expect(mustFix(addStepAfter(drawing, "review", "check", []).workflow)).toContain(
      '"Run a command" has no command.',
    );
    expect(addStepAfter(drawing, "gone", "check", []).stepId).toBeNull();
  });
});

describe("removing a step", () => {
  it("joins the arrows around it, and takes its loops and unused blanks along", () => {
    const without = removeStep(drawing, "build");
    expect(chain(without)).toEqual(["review<", "proof<review", "decide<proof"]);
    expect(without.loops).toEqual([]);
    expect(removeStep(drawing, "proof").blanks.map(({ id }) => id)).toEqual(["what_to_build"]);
    expect(mustFix(removeStep(drawing, "proof")).join()).not.toContain("blank");
    expect(describeChange(drawing, removeStep(drawing, "review"))).toBe(
      "Codex no longer checks the work.",
    );
  });
});

describe("moving a step", () => {
  it("swaps it with the one before or after", () => {
    const moved = moveEarlier(drawing, "proof");
    expect(moved && chain(moved)).toEqual([
      "build<",
      "proof<build",
      "review<proof",
      "decide<review",
    ]);
    expect(moveLater(drawing, "review")).toEqual(moved);
  });

  it("is not offered when it is not clear with which step", () => {
    expect(moveEarlier(drawing, "build")).toBeNull();
    expect(moveLater(drawing, "decide")).toBeNull();
  });
});

describe("arrows and loops", () => {
  it("knows which steps come later, so that no circle can be drawn", () => {
    expect([...laterSteps(drawing, "review")].toSorted()).toEqual(["decide", "proof"]);
  });

  it("sets how often the work goes back, or takes the loop away", () => {
    expect(setLoop(drawing, "review", "build", 5).loops).toEqual([
      { from: "review", backTo: "build", max: 5 },
    ]);
    expect(setLoop(drawing, "review", null, 1).loops).toEqual([]);
  });
});
