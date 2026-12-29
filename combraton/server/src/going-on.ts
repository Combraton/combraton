// A run whose drawing was to change is marked until its log is read: it may have gone on after its end.
import { thePath } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import type { RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";

import { notNow } from "./errors.ts";
import { nothingElseWasDone } from "./proposal-list.ts";
import { readLog } from "./read-log.ts";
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

/**
 * Takes in all that the log has of a marked run. Only this tells whether the runner took the order,
 * and whether the run went on after its end. Then it is open again. The mark goes last, so that what
 * could not be saved is read once more, from the start.
 */
export const readAnew = Effect.fn("readAnew")(function* (known: Known, runId: string) {
  const read = Effect.gen(function* () {
    known.delete(runId);
    const run = yield* (yield* Store).run(runId);
    const events = yield* readLog(runId);
    yield* Effect.forEach(events, takeIn(known, runId, shownOf(run)), { discard: true });
    yield* nothingElseWasDone(run);
    yield* setGoingOn(runId, false);
  });
  yield* read.pipe(
    Effect.retry({
      // One that does not answer has had its time.
      while: (error: CallError | RunnerError) =>
        error._tag === "RunnerError" || error.reason !== "notNow",
      schedule: Schedule.exponential("200 millis"),
      times: 2,
    }),
  );
});

const LOOK_AGAIN = Schedule.spaced("50 millis");

/**
 * Waits a short time until no run of a work is marked any more, and refuses then. Until its log is
 * read, a run can look finished while its agents work. With a `runId`, only that run counts.
 */
export const untilRead = Effect.fn("untilRead")(function* (workId: string, runId?: string) {
  const store = yield* Store;
  const unread = Effect.map(store.runsOf(workId), (runs) =>
    runs.find((run) => run.seen.goingOn && (runId ?? run.runId) === run.runId),
  );
  const found = yield* unread.pipe(
    // One in trouble stands still until the person presses "Continue" or "End the run".
    Effect.repeat({
      while: (run) => run !== undefined && run.trouble === null,
      times: 60,
      schedule: LOOK_AGAIN,
    }),
  );
  if (found === undefined) return;
  return yield* notNow(
    `Combraton has not read yet how far ${thePath[found.path]} of this work is.`,
    "Try again in a moment. If that path stands still, press Continue there, or end it.",
  );
});
