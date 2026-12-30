// What the server says of a run in the list, and of the steps where a new one can start.
import { stepsBefore } from "@combraton/drawing";
import type {
  RunInList,
  RunView,
  StartPlace,
  StartPlaces,
  WorkView,
} from "@combraton/drawing/views";

/** The paths of a run, as the list has them. */
export const inList = (runs: readonly RunView[], number: number): RunInList => ({
  number,
  paths: runs.map((run) => {
    const failed = run.steps.findLast(({ state }) => state === "failed");
    return {
      runId: run.runId,
      path: run.path,
      state: run.state,
      startedAt: run.startedAt,
      endedAt: run.endedAt,
      mergedAt: run.mergedAt,
      line: failed && run.state === "ended" ? failed.line : run.now,
      ...(failed && run.state === "ended" ? { failedStep: failed.stepId } : {}),
      changes: run.mergedAt ? "inYourFolder" : run.folderRemoved ? "removed" : "notInYourFolder",
    };
  }),
});

// A step can be a start when everything that does not come after it was done.
function placeAt({ workflow, steps }: RunView, stepId: string): StartPlace {
  const before = stepsBefore(workflow);
  const isAgain = (id: string) => id === stepId || before.get(id)?.has(stepId) === true;
  const ids = workflow.steps.map(({ id }) => id);
  const kept = ids.filter((id) => !isAgain(id));
  const missing = steps.find((one) => kept.includes(one.stepId) && one.state !== "done");
  const filesFrom = steps.find((one) => one.stepId === stepId)?.startedAt;
  if (missing || !filesFrom) {
    return {
      stepId,
      canStart: false,
      why: "A step before it did not finish.",
      nextAction: "Pick a step that comes earlier.",
    };
  }
  return { stepId, canStart: true, kept, again: ids.filter(isAgain), filesFrom };
}

/** From where in `run` a new run of `work`, with this number, can start. */
export function placesIn(work: WorkView, run: RunView, number: number): StartPlaces {
  const places = run.steps.map(({ stepId }) => placeAt(run, stepId));
  const failed = run.steps.find(({ state }) => state === "failed")?.stepId;
  return {
    number,
    version: work.version,
    goal: work.goal,
    places,
    recommended: places.find((one) => one.canStart && one.stepId === failed)?.stepId ?? null,
  };
}
