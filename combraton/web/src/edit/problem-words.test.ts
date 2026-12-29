import { checkWorkflow, type Workflow } from "@combraton/drawing";
import { describe, expect, it } from "vite-plus/test";

import { pickupWorkflow } from "../../examples/pickup.ts";
import { textAtStep } from "./problem-words.ts";

/** What stands at each place of a drawing whose steps were changed like this. */
function said(change: (step: Workflow["steps"][number]) => Workflow["steps"][number]) {
  const workflow = { ...pickupWorkflow, steps: pickupWorkflow.steps.map(change) };
  const { problems } = checkWorkflow(workflow, "person");
  return problems.map((problem) => textAtStep(problem, { workflow, values: {} }));
}

describe("what is wrong at one step", () => {
  it("does not name the step again", () => {
    expect(
      said((step) =>
        step.id === "build" && step.kind === "agent" ? { ...step, brief: "" } : step,
      ),
    ).toContain("This step does not say what the agent should do.");
    expect(
      said((step) => (step.kind === "check" ? { ...step, command: "npm\u200b test" } : step)),
    ).toContainEqual(expect.stringMatching(/^This check has a sign in its command/));
  });

  it("names it where the sentence speaks of other steps too", () => {
    const all = said((step) =>
      step.id === "plan" ? { ...step, after: ["read", "errors", "build"] } : step,
    );
    expect(all).toContainEqual(expect.stringMatching(/^“.+ wait for each other in a circle/));
    const twice = said((step) => ({ ...step, name: "Do the work" }));
    expect(twice.every((text) => !text.startsWith("This step"))).toBe(true);
  });

  it("stays as it is where no step is meant", () => {
    const workflow = { ...pickupWorkflow, name: "" };
    const { problems } = checkWorkflow(workflow, "person");
    const ofDrawing = problems.filter(({ stepId }) => stepId === null);
    expect(ofDrawing).not.toHaveLength(0);
    for (const one of ofDrawing) {
      expect(textAtStep(one, { workflow, values: {} })).toBe(one.text);
    }
  });
});
