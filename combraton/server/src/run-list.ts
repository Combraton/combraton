// All runs of a piece of work as a list, and one of them as a page shows it, also an old one.
import { keysHidden, stepsAfter } from "@combraton/drawing";
import type {
  BegunFrom,
  ChangesNow,
  PathInList,
  RunInList,
  RunView,
  StepView,
} from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import { goalOf } from "./goal.ts";
import { isOfNewest, numberedRuns } from "./new-run.ts";
import { planOf } from "./plan-changes.ts";
import { resultOf } from "./project-work.ts";
import { keepReceipt } from "./receipt.ts";
import type { RunRecord } from "./records.ts";
import { eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";
import { afterLimit } from "./words.ts";
import { shownRun, shownRuns } from "./work-view.ts";

/** The step that failed last, when nothing that comes after it ever began. */
export const failedStepOf = ({ workflow, steps }: RunView): StepView | undefined =>
  steps.findLast(({ stepId, state }) => {
    const after = stepsAfter(workflow, stepId);
    return state === "failed" && steps.every((one) => !after.has(one.stepId) || one.round === 0);
  });

// What a step was called in that run, without keys, or `undefined` for one without a name.
const nameIn = ({ workflow }: RunView, stepId: string): string | undefined =>
  keysHidden(workflow.steps.find(({ id }) => id === stepId)?.name ?? "").trim() || undefined;

/** Its result, or what came of it, in one line. */
function lineOf(run: RunRecord, view: RunView): string {
  if (view.state === "done") return resultOf(view)?.line ?? view.now;
  if (view.state !== "ended" || run.seen.endedUnread) return view.now;
  const nameOf = ({ stepId }: StepView) => nameIn(view, stepId) ?? "a step";
  const failed = failedStepOf(view);
  if (failed) return `“${nameOf(failed)}”: ${failed.line}`;
  const stopped = view.steps.findLast(({ state }) => state === "stopped");
  if (!stopped) return view.now;
  const { endedAtLimit } = run.seen;
  const how =
    endedAtLimit === undefined ? "You ended it" : `${afterLimit(endedAtLimit)} it was ended`;
  return `${how} while “${nameOf(stopped)}” was at work.`;
}

function changesOf({ mergedAt, folderRemoved, endedAt, receipt, seen }: RunRecord): ChangesNow {
  if (mergedAt !== null) return "inYourFolder";
  // Nobody saw the end of that merge, so its files can be there.
  if (seen.merging) return "unknown";
  if (endedAt === null || receipt === null) return "unknown";
  if (receipt.files.length === 0) return "nothingChanged";
  return folderRemoved === null ? "notInYourFolder" : "removed";
}

const pathInList = (run: RunRecord): PathInList => {
  const view = shownRun(run, run.plan.goal);
  const { runId, path, state, startedAt, endedAt, mergedAt } = view;
  const about = { runId, path, state, startedAt, endedAt, mergedAt };
  const failed = state === "ended" ? failedStepOf(view) : undefined;
  return {
    ...about,
    line: lineOf(run, view),
    ...(failed && { failedStep: failed.stepId }),
    changes: changesOf(run),
  };
};

// The step from which a run began, with the name that it had in that older run: it can have another now.
function fromIn(runs: readonly RunRecord[], from: BegunFrom): NonNullable<RunInList["from"]> {
  const old = runs.find(({ runId }) => runId === from.runId);
  const stepName = old && nameIn(shownRun(old, old.plan.goal), from.stepId);
  return { ...from, ...(stepName !== undefined && { stepName }) };
}

/** Every run of these, the oldest first. */
export const inList = (runs: readonly RunRecord[]): readonly RunInList[] =>
  numberedRuns(runs).map(({ run, number }) => {
    const second = runs.findLast(({ branchedFrom }) => branchedFrom?.runId === run.runId);
    const { begunFrom, dueAt } = run.plan;
    const paths = [run, ...(second ? [second] : [])].map(pathInList);
    const begun = {
      ...(begunFrom && { from: fromIn(runs, begunFrom) }),
      ...(dueAt && { dueAt }),
    };
    return { number, ...begun, paths };
  });

// A merge that broke off and a log that is not read leave open what there is, so no receipt helps.
const lacksReceipt = ({ endedAt, mergedAt, receipt, seen }: RunRecord) =>
  endedAt !== null && mergedAt === null && receipt === null && !seen.merging && !seen.goingOn;

/** The same work, but whoever breaks it off goes on at once and does not wait until it has stopped. */
const stopsAlone = <A, E, R>(work: Effect.Effect<A, E, R>) =>
  Effect.uninterruptibleMask((restore) =>
    Effect.flatMap(Effect.forkDetach(restore(work)), (fiber) =>
      restore(Fiber.join(fiber)).pipe(
        Effect.onInterrupt(() => Effect.forkDetach(Fiber.interrupt(fiber))),
      ),
    ),
  );

/**
 * All runs of a piece of work. The page asks as soon as a run ends, when its receipt is not kept yet.
 * Whoever needs it first makes it, here for the newest run only, or old broken ones would be tried at
 * every question. A folder that does not answer holds up nobody, also when the look at it cannot stop.
 */
const runsWithReceipt = Effect.fnUntraced(function* (workId: string) {
  const store = yield* Store;
  const runs = yield* store.runsOf(workId);
  const missing = runs.filter((run) => lacksReceipt(run) && isOfNewest(run, runs));
  if (missing.length === 0) return runs;
  const make = ({ runId }: RunRecord) =>
    stopsAlone(keepReceipt(runId)).pipe(
      Effect.timeout("5 seconds"),
      Effect.catchCause((cause) =>
        Effect.logWarning("The receipt of a run could not be made", { runId }, cause),
      ),
    );
  yield* Effect.forEach(missing, make, { concurrency: "unbounded", discard: true });
  return yield* store.runsOf(workId);
});

/** Every run of a piece of work, the newest first. */
export const listRuns = Effect.fn("listRuns")(function* ({ workId }: { readonly workId: string }) {
  yield* (yield* Store).work(workId);
  return { runs: inList(yield* runsWithReceipt(workId)).toReversed() };
});

/**
 * What a card from an older version does not say: what has begun, so that nobody can change it. When
 * its log cannot be read, that stays open, and the page may not offer a change.
 */
const withPlanOf = (run: RunRecord, view: RunView) =>
  view.plan !== undefined
    ? Effect.succeed(view)
    : eventsOf(run).pipe(
        Effect.timeout("5 seconds"),
        Effect.map((events) => ({ ...view, ...planOf(run, events) })),
        Effect.catch((error) =>
          Effect.logWarning("Nobody can tell what has begun in a run", { error }).pipe(
            Effect.as(view),
          ),
        ),
      );

/** One run with its other path, however old it is, as they stand on the page of their work. */
export const showRun = Effect.fn("showRun")(function* ({ runId }: { readonly runId: string }) {
  const store = yield* Store;
  const { workId, branchedFrom } = yield* store.run(runId);
  const first = branchedFrom?.runId ?? runId;
  const all = yield* store.runsOf(workId);
  const goal = goalOf(yield* store.work(workId));
  const both = shownRuns(
    all.filter((run) => run.runId === first || run.branchedFrom?.runId === first),
  );
  return { runs: yield* Effect.forEach(both, (run) => withPlanOf(run, shownRun(run, goal))) };
});
