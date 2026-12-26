import { checkWorkflow, type Workflow } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";

import { pickupWorkflow } from "../../examples/pickup.ts";
import {
  addAgent,
  type Added,
  addWith,
  arrowBetween,
  canWaitFor,
  connect,
  disconnect,
  toReview,
} from "./canvas-edits.ts";
import { removeStep } from "./step-edits.ts";

const agents = ["claude", "codex"] as const;
const waits = (workflow: Workflow, stepId: string) =>
  workflow.steps.find(({ id }) => id === stepId)?.after;
const add = (workflow: Workflow, kind: Added, chosen: string | null) => {
  const added = addWith(workflow, kind, chosen, agents);
  if ("refused" in added) throw new Error(added.refused);
  return added;
};
const last = pickupWorkflow.steps.at(-1)?.id ?? "";

describe("a step that is added with a button", () => {
  it("goes after the chosen step, and what waited for that one waits for the new one", () => {
    const { workflow, stepId } = add(pickupWorkflow, "agent", "plan");
    expect(waits(workflow, stepId)).toEqual(["plan"]);
    const waited = pickupWorkflow.steps.filter(({ after }) => after.includes("plan"));
    expect(waited.length).toBeGreaterThan(0);
    for (const { id } of waited) expect(waits(workflow, id)).toContain(stepId);
  });

  it("goes after the last step when none is chosen, or the chosen one is gone", () => {
    for (const chosen of [null, "gone"]) {
      const { workflow, stepId } = add(pickupWorkflow, "agent", chosen);
      expect(waits(workflow, stepId)).toEqual([last]);
    }
  });

  it("goes behind the review when it is a check of a reviewed step", () => {
    const { workflow, stepId } = add(pickupWorkflow, "check", "build");
    expect(waits(workflow, stepId)).toEqual(["review"]);
  });
});

describe("a review loop", () => {
  it("goes to the chosen agent, and sends the work back to it", () => {
    const without = removeStep(pickupWorkflow, "review");
    expect(toReview(without, "build")).toEqual({ stepId: "build" });
    const { workflow, stepId } = add(without, "review", "build");
    expect(workflow.loops).toContainEqual({ from: stepId, backTo: "build", max: 2 });
  });

  it("says so when every agent that changes files has one, or none changes files", () => {
    let now = pickupWorkflow;
    for (let count = 0; count < 9; count += 1) {
      const added = addWith(now, "review", null, agents);
      if ("refused" in added) break;
      now = added.workflow;
    }
    expect(toReview(now, null)).toEqual({ refused: "Every agent already has a review loop." });
    const reading = { ...now, steps: now.steps.filter(({ id }) => id === "read") };
    expect(toReview(reading, "read")).toEqual({
      refused: "No agent here changes files, so there is nothing to review.",
    });
  });
});

describe("an agent that is dropped on the ground", () => {
  it("waits for nothing, or for the step its arrow came from, and changes no other step", () => {
    const alone = addAgent(pickupWorkflow, null, agents);
    expect(waits(alone.workflow, alone.stepId)).toEqual([]);
    const after = addAgent(pickupWorkflow, "plan", agents);
    expect(waits(after.workflow, after.stepId)).toEqual(["plan"]);
    expect(after.workflow.steps.slice(0, -1)).toEqual(pickupWorkflow.steps);
  });
});

describe("an arrow", () => {
  it("makes one step wait for another, and can be taken away again", () => {
    const edge = { from: "errors", to: last };
    expect(arrowBetween(pickupWorkflow, edge)).toBe("new");
    const joined = connect(pickupWorkflow, edge);
    expect(waits(joined, last)).toContain("errors");
    expect(arrowBetween(joined, edge)).toBe("there");
    expect(disconnect(joined, edge)).toEqual(pickupWorkflow);
  });

  it("never makes a circle", () => {
    const back = { from: last, to: "plan" };
    expect(arrowBetween(pickupWorkflow, back)).toBe("circle");
    expect(connect(pickupWorkflow, back)).toBe(pickupWorkflow);
    expect(arrowBetween(pickupWorkflow, { from: "plan", to: "plan" })).toBe("circle");
  });

  it("needs both of its steps, one of which can be gone since it was begun", () => {
    for (const edge of [
      { from: "gone", to: last },
      { from: "plan", to: "gone" },
    ]) {
      expect(arrowBetween(pickupWorkflow, edge)).toBe("gone");
      expect(connect(pickupWorkflow, edge)).toBe(pickupWorkflow);
    }
    expect(canWaitFor(pickupWorkflow, "gone").size).toBe(0);
  });

  it("leaves everything else to the checker, which then says what is wrong", () => {
    const targets = canWaitFor(pickupWorkflow, "read");
    expect(targets.has("errors")).toBe(true);
    expect(targets.has("plan")).toBe(false);
    const loose = disconnect(pickupWorkflow, { from: "review", to: "tests" });
    expect(checkWorkflow(loose, "person").problems).not.toEqual([]);
  });
});
