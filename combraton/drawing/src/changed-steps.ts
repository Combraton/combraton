// Which steps are others after a change. The box of a proposal, the drawing that shows it, and the line of
// what was applied all say the same, because all of them ask here.
import * as Equal from "effect/Equal";

import type { Step, Workflow } from "./workflow.ts";

/** What a change does with a step. */
export type StepChange = "added" | "changed" | "removed";

/** Where a step sends the work back to. That belongs to the step, although the drawing keeps it apart. */
export const loopsFrom = ({ loops }: Workflow, id: string) =>
  loops.filter(({ from }) => from === id);

/**
 * The steps that a change adds, changes or takes away, in the order of the drawing, and those that go at
 * the end. `readAnew` are the steps with a text that says something else only through other answers.
 */
export function changedSteps(
  before: Workflow,
  after: Workflow,
  readAnew: readonly string[] = [],
): readonly { readonly what: StepChange; readonly step: Step }[] {
  const old = new Map(before.steps.map((step) => [step.id, step]));
  const isSame = (step: Step) =>
    !readAnew.includes(step.id) &&
    Equal.equals(old.get(step.id), step) &&
    Equal.equals(loopsFrom(before, step.id), loopsFrom(after, step.id));
  const stay = new Set(after.steps.map(({ id }) => id));
  return [
    ...after.steps
      .filter((step) => !isSame(step))
      .map((step) => ({
        what: old.has(step.id) ? ("changed" as const) : ("added" as const),
        step,
      })),
    ...before.steps
      .filter(({ id }) => !stay.has(id))
      .map((step) => ({ what: "removed" as const, step })),
  ];
}
