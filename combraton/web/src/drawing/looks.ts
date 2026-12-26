// The word and the look of a step that has run.
import { canProve, isWriter, type Step, stepsAfter } from "@combraton/drawing";
import type { RunView, StepView } from "@combraton/drawing/views";

import { type StateLook, stepLook } from "../parts/state-word.tsx";

/** The state of a step that has run, in the words a card, its panel and the line of time share. */
export function ranLook(step: Step | undefined, view: StepView, from: string | null): StateLook {
  // An answer taken over from the first path says so, as every step that did not run here does.
  if (step?.kind === "question" && view.state === "done" && from === null)
    return { word: "Answered", tone: "quiet" };
  return stepLook(view, from);
}

// The checks that looked at what a step changed. In a loop that is the work of the step that builds,
// and not of the one that reviews it. A check of an earlier round says nothing of this one.
function checksOf(step: Step, view: StepView, { workflow, steps }: RunView): readonly StepView[] {
  const { loops } = workflow;
  const reviews = loops.some(({ from }) => from === step.id);
  const builds = loops.some(({ backTo }) => backTo === step.id);
  if (!isWriter(step) || (reviews && !builds)) return [];
  const later = stepsAfter(workflow, step.id);
  const checks = workflow.steps.filter((one) => canProve(one) && later.has(one.id));
  const { endedAt: doneAt } = view;
  return steps.filter(
    ({ stepId, reused, endedAt }) =>
      !reused &&
      checks.some(({ id }) => id === stepId) &&
      doneAt !== null &&
      endedAt !== null &&
      endedAt >= doneAt,
  );
}

/**
 * What a check said about the finished work of an agent, or `null`. It is never green: only the
 * command itself passed.
 */
export function checkedLook(
  step: Step | undefined,
  view: StepView,
  run: RunView,
): StateLook | null {
  if (step === undefined || view.state !== "done" || view.reused) return null;
  const checks = checksOf(step, view, run);
  if (checks.some(({ state }) => state === "failed"))
    return { word: "Its check failed", tone: "failed" };
  return checks.some(({ state, proved }) => state === "done" && proved)
    ? { word: "Its check passed", tone: "quiet" }
    : null;
}
