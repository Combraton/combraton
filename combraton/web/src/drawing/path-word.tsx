import type { RunView, WorkView } from "@combraton/drawing/views";

import { twoRuns } from "./path-cards.ts";
import { drawnPaths, sharedSteps } from "./two-paths.ts";

/** Which path the open step is of, in the words of the drawing. Nothing while there is only one. */
export function PathWord({
  work,
  run,
  stepId,
}: {
  readonly work: Pick<WorkView, "runs">;
  readonly run: RunView | null;
  readonly stepId: string;
}) {
  const runs = twoRuns(work);
  if (runs === null || run === null) return null;
  // A check proves something only on the path that it ran on.
  const isCheck = run.workflow.steps.find(({ id }) => id === stepId)?.kind === "check";
  const isShared =
    !isCheck && run.path === "first" && sharedSteps(runs.first, runs.second).has(stepId);
  return (
    <span className="block text-xs font-normal text-muted-foreground">
      {drawnPaths[isShared ? "both" : run.path]}
    </span>
  );
}
