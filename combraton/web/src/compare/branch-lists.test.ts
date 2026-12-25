import type { Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { firstRun } from "../../examples/compare-data.ts";
import { costAgain, firstChoice, mayWorkAgain } from "./branch-lists.tsx";

const { workflow } = firstRun;
const stepsOf = (...ids: readonly string[]) => workflow.steps.filter(({ id }) => ids.includes(id));
const looped = (...loops: Workflow["loops"]): Workflow => ({ ...workflow, loops });

describe("what a new path does again", () => {
  it("names a kept step that a later one can send the work back to, with all that comes after it", () => {
    const back = mayWorkAgain(
      looped({ from: "review", backTo: "plan", max: 2 }),
      stepsOf("review", "tests"),
    );
    expect([...back]).toEqual([
      ["plan", "Review the change"],
      ["window", "Review the change"],
      ["build", "Review the change"],
    ]);
  });

  it("follows a kept step that works again to a loop of its own, and leaves other loops alone", () => {
    const loops = [
      { from: "build", backTo: "read", max: 1 },
      { from: "review", backTo: "build", max: 1 },
    ];
    expect([...mayWorkAgain(looped(...loops), stepsOf("review")).keys()]).toContain("read");
    expect(mayWorkAgain(looped(...loops), stepsOf("tests")).size).toBe(0);
  });

  it("names the steps that never ran beside the sum", () => {
    const again = stepsOf("build", "review");
    const without = (id: string): RunView => ({
      ...firstRun,
      steps: firstRun.steps.map((step) =>
        step.stepId === id ? { ...step, state: "waiting", round: 0, cost: null } : step,
      ),
    });
    expect(costAgain(firstRun, again)).not.toContain("has not run yet");
    expect(costAgain(without("review"), again)).toMatch(
      /cost: .+\. "Review the change" has not run yet, so its cost is not in it\.$/,
    );
  });
});

describe("the place that is chosen at first", () => {
  const places = ["read", "plan", "build"].map((stepId, at, ids) => ({
    stepId,
    kept: ids.slice(0, at + 1),
  }));

  it("is the last one where this run has built nothing, and a chat before it does not count", () => {
    expect(firstChoice(places, firstRun)?.stepId).toBe("plan");
    const steps = workflow.steps.map((step) =>
      step.id === "read" && step.kind === "agent" ? { ...step, files: "changes" as const } : step,
    );
    const built = { ...firstRun, workflow: { ...workflow, steps } };
    expect(firstChoice(places, built)?.stepId).toBe("read");
    const reused = built.steps.map((step) =>
      step.stepId === "read" ? { ...step, reused: true } : step,
    );
    expect(firstChoice(places, { ...built, steps: reused })?.stepId).toBe("plan");
  });
});
