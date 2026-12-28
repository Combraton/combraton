// A run whose drawing was to change is marked until its log is read: it may have gone on after its end.
import type { CallError } from "@combraton/drawing/views";
import { type RunnerError, RunLog } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";

import { notNow } from "./errors.ts";
import { type RunRecord } from "./records.ts";
import { Store } from "./store.ts";
import { type Known, takeIn } from "./take-in.ts";

/** Marks a run before the runner hears of a change, or takes the mark away once its log is read. */
export const setGoingOn = Effect.fnUntraced(function* (runId: string, isGoingOn: boolean) {
  yield* (yield* Store).changeRun(runId, ({ seen: { goingOn: _before, ...seen }, ...run }) => ({
    ...run,
    seen: isGoingOn ? { ...seen, goingOn: true } : seen,
  }));
});

/** How many events of a run the pages have seen the result of. */
export const shownOf = ({ view, eventsSeen }: RunRecord) => (view === null ? 0 : eventsSeen);

/** How long the log of one run may take. It is read in one go, so more means that it hangs. */
const LONGEST_READ = "5 seconds";

/**
 * Takes in all that the log has of a marked run. Only this tells whether the runner took the order,
 * and whether the run went on after its end. Then it is open again. The mark goes last, so that what
 * could not be saved is read once more, from the start.
 */
export const readAnew = Effect.fn("readAnew")(function* (known: Known, runId: string) {
  const read = Effect.gen(function* () {
    known.delete(runId);
    const run = yield* (yield* Store).run(runId);
    const events = yield* (yield* RunLog).read(runId).pipe(Effect.timeout(LONGEST_READ));
    yield* Effect.forEach(events, takeIn(known, runId, shownOf(run)), { discard: true });
    yield* setGoingOn(runId, false);
  });
  yield* read.pipe(
    Effect.retry({
      while: (error: CallError | RunnerError | { readonly _tag: "TimeoutError" }) =>
        error._tag !== "TimeoutError",
      schedule: Schedule.exponential("200 millis"),
      times: 2,
    }),
    Effect.catchTags({
      TimeoutError: () =>
        Effect.fail(notNow("Combraton waits for the log of this run, and it does not answer.")),
    }),
  );
});

const LOOK_AGAIN = Schedule.spaced("50 millis");

/**
 * Waits a short time until no run of a work is marked any more, and refuses then. Until its log is
 * read, a run can look finished while its agents work.
 */
export const untilRead = Effect.fn("untilRead")(function* (workId: string) {
  const store = yield* Store;
  const unread = Effect.map(store.runsOf(workId), (runs) =>
    runs.find(({ seen }) => seen.goingOn === true),
  );
  const found = yield* unread.pipe(
    // One in trouble stands still until the person presses "Continue".
    Effect.repeat({
      while: (run) => run !== undefined && run.trouble === null,
      times: 60,
      schedule: LOOK_AGAIN,
    }),
  );
  if (found === undefined) return;
  return yield* notNow(
    "Combraton has not read yet how far a run of this work is.",
    "Try again in a moment. If the run stands still, press Continue there first.",
  );
});
