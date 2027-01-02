// The person changes the drawing of a run, or goes on with one that has finished.
import { thePath, type Workflow } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import { DrawingRuns, type NewPlan } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";

import { fromRunner, mayBeMerged, notNow, runItAgain } from "./errors.ts";
import { refuseOtherMerged, relativesOf } from "./family.ts";
import { Following } from "./following.ts";
import { checkModels } from "./models.ts";
import { isOfNewest } from "./new-run.ts";
import { planOf } from "./plan-changes.ts";
import { inputOf, type RunRecord } from "./records.ts";
import { eventsOf } from "./run-past.ts";
import { refuseAtWork } from "./still-at-work.ts";
import { Store } from "./store.ts";
import { shownRuns } from "./work-view.ts";

/** Refuses a run that others have left behind: what it does now could never be merged, or be seen. */
const refuseLeftBehind = Effect.fnUntraced(function* (run: RunRecord) {
  if (!isOfNewest(run, yield* (yield* Store).runsOf(run.workId))) {
    return yield* notNow(
      "There is a newer run of this work.",
      "Change that one, or press “Start from a step” to go on from this one in a new run.",
    );
  }
  yield* refuseOtherMerged(run);
});

/** The folder of a run in which work can go on, now or after its end. */
const folderToGoOnIn = Effect.fnUntraced(function* (run: RunRecord) {
  const { archived } = yield* (yield* Store).work(run.workId);
  if (archived) return yield* notNow("This work is in the archive.", "Unarchive it first.");
  if (run.mergedAt !== null) {
    return yield* notNow("This path is in your folder already, so it does not go on.", runItAgain);
  }
  if (run.seen.merging) return yield* mayBeMerged(thePath[run.path]);
  yield* refuseLeftBehind(run);
  if (run.folderRemoved !== null) {
    return yield* notNow("You removed the folder of this run.", runItAgain);
  }
  // The server can end a run that the runner lost, so only the finished one has its end in the log.
  if (run.endedAt !== null && run.view?.state !== "done") {
    return yield* notNow("This run is over.", runItAgain);
  }
  if (run.trouble !== null) {
    return yield* notNow("This run is paused.", "Let it go on first, then change it.");
  }
  if (run.folder !== null) return run.folder;
  return yield* notNow("The folder of this run is not ready yet.", "Try again in a moment.");
});

/**
 * Whether no run of a work goes on any more, by the rules above, also when there is none. Then a change
 * of its drawing is for the next run. `runs` are all of that work.
 */
export const noneGoesOn = (runs: readonly RunRecord[]) =>
  shownRuns(runs).every((run) => {
    const isMerged = [run, ...relativesOf(run, runs)].some(({ mergedAt }) => mergedAt !== null);
    // A folder with the mark "begun" may turn out to be whole.
    const isOver = isMerged || run.folderRemoved === "done" || run.view?.state !== "done";
    return run.endedAt !== null && !run.seen.merging && isOver;
  });

/** A run that could not start says so within a moment. */
const SOON = Schedule.spaced("50 millis");

/**
 * What to tell when the runner answered with an error. It saves the change first and starts after that,
 * so the change can hold all the same: only the log knows. `before` is the plan from before the order.
 */
const unlessSaved = Effect.fnUntraced(function* (runId: string, before: number, error: CallError) {
  const read = (yield* Store).run(runId);
  const run = yield* read;
  const { plan } = planOf(run, yield* eventsOf(run));
  if (run.seen.goingOn === true || plan === before) return yield* error;
  const { trouble } = yield* read.pipe(
    Effect.repeat({ while: (now) => now.trouble === null, times: 20, schedule: SOON }),
  );
  if (trouble === null) return;
  return yield* notNow("The change is saved. The run stands still.", "Press Continue.");
});

type Change = Omit<NewPlan, "input"> & { readonly runId: string };

/** A run whose drawing may change now, with the number of its drawing and the steps that have begun. */
export const openForChange = Effect.fnUntraced(function* (runId: string) {
  const run = yield* (yield* Store).run(runId);
  const folder = yield* folderToGoOnIn(run);
  const events = yield* eventsOf(run);
  return { run, events, input: inputOf(run, folder), ...planOf(run, events) };
});

/** Refuses a new drawing in which an agent could not work, or while one is left from before the end. */
export const refuseWorkers = Effect.fnUntraced(function* (
  { run, begun }: Effect.Success<ReturnType<typeof openForChange>>,
  workflow: Workflow,
) {
  const steps = workflow.steps.filter(({ id }) => !begun.includes(id));
  yield* checkModels({ workflow: { ...workflow, steps }, reused: [] });
  if (run.endedAt !== null) yield* refuseAtWork(run);
});

/** `changePlan` for a decision that stands in the row of its work already. */
export const changePlanNow = Effect.fn("changePlanNow")(function* ({ runId, ...how }: Change) {
  const runs = yield* DrawingRuns;
  const open = yield* openForChange(runId);
  yield* refuseWorkers(open, how.workflow);
  const order = runs.changePlan({ ...how, input: open.input }).pipe(Effect.catch(fromRunner));
  // Also for a run that is open here: it can come to its end before the runner has the order.
  yield* (yield* Following)
    .change(runId, order)
    .pipe(Effect.catch((error) => unlessSaved(runId, open.plan, error)));
});

/**
 * Gives a run another drawing for all that has not begun, also after its end: then it goes on in the
 * same folder. The runner refuses what cannot be, and then nothing has changed.
 */
export const changePlan = Effect.fn("changePlan")(function* (how: Change) {
  const { workId } = yield* (yield* Store).run(how.runId);
  yield* (yield* Following).oneByOne(workId)(changePlanNow(how));
});
