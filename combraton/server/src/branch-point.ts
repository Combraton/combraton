// Where in the first path a second one begins: with which files, and which steps it takes over.
import { type Step, stepsAfter, stepsBefore, type Workflow } from "@combraton/drawing";
import type { BranchKind } from "@combraton/drawing/views";
import type { FilePoint, NumberedRunEvent } from "@combraton/runner";

import { type Progress, stepOf } from "./progress.ts";

/** The place in the first path where the second one leaves it. */
export interface BranchPoint {
  /** `null` when no step started since, so the files are still those of this place. */
  readonly files: FilePoint | null;
  /** The steps whose results the second path takes over, in the order of the drawing. */
  readonly kept: readonly string[];
  /** What was said in the first path from this event on belongs only to that path. */
  readonly saidUntil: number;
}

/** The start of an agent or a command. Its files were saved before it changed any. */
interface Start {
  readonly number: number;
  readonly stepId: string;
  readonly files: FilePoint | null;
}

/** Every start in these events, but not that of a second agent: its files are those of the first. */
export const startsIn = (events: readonly NumberedRunEvent[]): readonly Start[] =>
  events.flatMap(({ number, event }) => {
    const isStart = event.type === "stepStarted" || (event.type === "stepStarting" && !event.again);
    return isStart ? [{ number, stepId: event.stepId, files: event.filesBefore }] : [];
  });

const endOf = (events: readonly NumberedRunEvent[], stepId: string) =>
  events.findLast(
    ({ event }) =>
      (event.type === "stepEnded" || event.type === "checkEnded" || event.type === "answered") &&
      event.stepId === stepId,
  )?.number ?? 0;

/**
 * The first start of a step after all that it builds on had its last end. It is `undefined` when the
 * step has not run since then.
 */
export const startOf = (
  workflow: Workflow,
  events: readonly NumberedRunEvent[],
  stepId: string,
): Start | undefined => {
  const before = [...(stepsBefore(workflow).get(stepId) ?? [])];
  const begins = Math.max(0, ...before.map((id) => endOf(events, id)));
  return startsIn(events).find((start) => start.stepId === stepId && start.number > begins);
};

/** Whether the run could go on past a step: it is done, or the person went on without it. */
export const isPassed = ({ steps, letThrough }: Progress, stepId: string) =>
  steps.get(stepId)?.state === "done" || letThrough.has(stepId);

/**
 * Finds the place right after a step, or right before its first round. "Before" counts from the end
 * of the steps it builds on, so all it did in later rounds is left behind too.
 */
export function branchPoint(
  progress: Progress,
  events: readonly NumberedRunEvent[],
  { stepId, kind }: { readonly stepId: string; readonly kind: BranchKind },
): BranchPoint {
  const { workflow } = progress;
  const starts = startsIn(events);
  const lastStart = (id: string) => starts.findLast((start) => start.stepId === id);
  const itself = startOf(workflow, events, stepId);
  const place = kind === "branch" ? endOf(events, stepId) + 1 : (itself?.number ?? Infinity);
  // A question has no files of its own. They are those of whatever starts next.
  const next = starts.find(({ number, files }) => number >= place && files !== null);
  const until = next?.number ?? Infinity;
  const reads = (step: Step | undefined) =>
    step !== undefined && "files" in step && step.files === "reads";
  // Others may still read beside a step that only reads. What it saw is known since it began.
  const own =
    reads(stepOf(progress, stepId)) && kind === "branch" ? lastStart(stepId)?.files : null;

  const again = new Set(kind === "redo" ? [stepId] : []);
  const runAgain = (id: string) => {
    for (const one of [id, ...stepsAfter(workflow, id)]) again.add(one);
  };
  for (const id of stepsAfter(workflow, stepId)) again.add(id);
  for (const step of workflow.steps) {
    const { id } = step;
    // Steps that read side by side all began with the same files, so the others stay.
    const isBeside = reads(step) && lastStart(id)?.files?.ref === next?.files?.ref;
    if (!isPassed(progress, id) || (endOf(events, id) > until && !isBeside)) runAgain(id);
  }
  return {
    files: next?.files ?? own ?? null,
    saidUntil: starts.find(({ number }) => number >= place)?.number ?? Infinity,
    kept: workflow.steps.map(({ id }) => id).filter((id) => !again.has(id)),
  };
}
