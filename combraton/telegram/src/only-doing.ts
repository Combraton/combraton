import type { StepView, WorkUpdate, WorkView } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";

const withoutDoing = ({ doing: _doing, ...step }: StepView) => step;

/**
 * Whether an update tells only what an agent does at this moment. That changes up to once a second,
 * no message says it, and each look at a work reads our database.
 */
export function saysOnlyDoing(before: WorkView | null, update: WorkUpdate): boolean {
  if (update.type !== "step") return false;
  const run = before?.runs.find(({ runId }) => runId === update.runId);
  const old = run?.steps.find(({ stepId }) => stepId === update.step.stepId);
  return old !== undefined && Equal.equals(withoutDoing(old), withoutDoing(update.step));
}
