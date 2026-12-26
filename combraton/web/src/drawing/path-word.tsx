import type { RunView, WorkView } from "@combraton/drawing/views";

import { twoRuns } from "./path-cards.ts";
import { drawnPaths, sharedSteps } from "./two-paths.ts";

interface StepOfRun {
  readonly work: Pick<WorkView, "runs">;
  readonly run: RunView | null;
  readonly stepId: string;
}

/** Which path a step is of, in the words of the drawing. `null` while there is only one. */
export function pathOfStep({ work, run, stepId }: StepOfRun): string | null {
  const runs = twoRuns(work);
  if (runs === null || run === null) return null;
  // A check proves something only on the path that it ran on.
  const isCheck = run.workflow.steps.find(({ id }) => id === stepId)?.kind === "check";
  const isShared =
    !isCheck && run.path === "first" && sharedSteps(runs.first, runs.second).has(stepId);
  return drawnPaths[isShared ? "both" : run.path];
}

/** Which path the open step is of. Nothing while there is only one. */
export function PathWord(props: StepOfRun) {
  const path = pathOfStep(props);
  if (path === null) return null;
  return <span className="block text-xs font-normal text-muted-foreground">{path}</span>;
}
