// The drawing of a run can change while it runs: what has not begun can, what has begun never can.
import type { Step, Workflow } from "@combraton/drawing";
import * as Equal from "effect/Equal";

import type { RunHistory } from "./history.ts";
import type { RunInput } from "./runs.ts";

const stepIn = ({ steps }: Workflow, stepId: string) => steps.find(({ id }) => id === stepId);

/** Whether a step has begun, so that nobody may change it any more. */
export const hasBegun = ({ steps }: Pick<RunHistory, "steps">, stepId: string): boolean =>
  steps.get(stepId)?.begun ?? false;

/** The first step that has begun and is gone or another one in the new drawing, or `null`. */
export function changedAfterStart(history: RunHistory, workflow: Workflow): Step | null {
  const { workflow: now } = history.input;
  const loopsOf = ({ loops }: Workflow, stepId: string) =>
    loops.filter(({ from }) => from === stepId);
  const isSame = (step: Step) =>
    Equal.equals(step, stepIn(workflow, step.id)) &&
    Equal.equals(loopsOf(now, step.id), loopsOf(workflow, step.id));
  return now.steps.find((step) => hasBegun(history, step.id) && !isSame(step)) ?? null;
}

const agentOf = (workflow: Workflow, stepId: string) => {
  const step = stepIn(workflow, stepId);
  return step !== undefined && "agent" in step ? step.agent : null;
};
const briefOf = (workflow: Workflow, stepId: string) => {
  const step = stepIn(workflow, stepId);
  return step !== undefined && "brief" in step ? step.brief : null;
};

/**
 * The run with this drawing. A second path may hold more for a step than its drawing says. Where the
 * person changed that since, the drawing wins: a new brief, or an agent that cannot go on in a copy
 * of the chat of another one.
 */
export function withPlan<Input extends Pick<RunInput, "workflow" | "given" | "continueChats">>(
  input: Input,
  workflow: Workflow,
): Input {
  const { given, workflow: before, continueChats } = input;
  const isSame = (of: typeof briefOf, stepId: string) =>
    of(before, stepId) === of(workflow, stepId);
  const changes = given?.changes.filter(
    ({ part }) => part !== "brief" || isSame(briefOf, given.stepId),
  );
  return {
    ...input,
    workflow,
    continueChats: continueChats.filter(({ stepId }) => isSame(agentOf, stepId)),
    ...(given && changes && { given: { ...given, changes } }),
  };
}
