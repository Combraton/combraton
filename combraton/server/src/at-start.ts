// What a start of the app does with the runs that it finds. None of them holds up another.
import type { CallError } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

import { remakeCard } from "./receipt.ts";
import type { RunRecord } from "./records.ts";
import { Store } from "./store.ts";
import { readEnd } from "./unread-end.ts";

/** Does something with each of these runs at the same time. One that breaks or hangs stays alone. */
const withEach = <R>(
  runs: readonly RunRecord[],
  work: (run: RunRecord) => Effect.Effect<unknown, CallError, R>,
  failed: string,
) =>
  Effect.forEach(
    runs,
    (run) =>
      Effect.catchCause(work(run), (cause) =>
        Effect.logWarning(failed, { runId: run.runId }, cause),
      ),
    { concurrency: "unbounded", discard: true },
  );

/** Makes the cards of runs that rest by the rules of this version. */
export const remakeCards = (runs: readonly RunRecord[]) =>
  withEach(
    runs.filter(
      ({ view, receipt, mergedAt }) => view !== null && receipt === null && mergedAt === null,
    ),
    remakeCard,
    "A card could not be made anew",
  );

/** Whether a start of the app goes on with a run. */
const isToLaunch = ({ endedAt, view, trouble, folder, seen }: RunRecord): boolean => {
  // Only the person can say that a folder is to be prepared once more.
  if (trouble !== null && folder === null) return false;
  return endedAt === null || view === null || seen.goingOn === true;
};

/** Launches the runs that were open when the app stopped. */
export const launchAll = <R>(
  runs: readonly RunRecord[],
  launch: (run: RunRecord) => Effect.Effect<void, CallError, R>,
) => withEach(runs.filter(isToLaunch), launch, "A run could not be launched");

/** Asks once more for the logs of runs that the person ended without one, and stops what is left. */
export const readEnds = (runs: readonly RunRecord[]) =>
  withEach(
    runs.filter(({ seen }) => seen.endedUnread === true),
    readEnd,
    "The log of an ended run could still not be read",
  );

/**
 * Launches a run that a start of the app found, if it still is as it was found. The person can have
 * gone on with it, changed or ended it before its turn came, and then it is followed already or over.
 */
export const launchFound = Effect.fnUntraced(function* <R>(
  found: RunRecord,
  isCarried: Effect.Effect<boolean>,
  launch: Effect.Effect<void, CallError, R>,
) {
  const now = yield* (yield* Store).run(found.runId);
  const isOther = (now.trouble === null) !== (found.trouble === null);
  if (isOther || !isToLaunch(now) || (yield* isCarried)) return;
  yield* launch;
});
