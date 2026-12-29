// A run that the person ended although its log could not be read, so nobody knows how far it came.
import { DrawingRuns, RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

import { fromRunner, notNow } from "./errors.ts";
import { isPlanEvent, takePlan } from "./plan-changes.ts";
import { nothingElseWasDone } from "./proposal-list.ts";
import { readLog } from "./read-log.ts";
import { keepReceipt } from "./receipt.ts";
import type { RunRecord } from "./records.ts";
import { Store } from "./store.ts";
import { drawAnew, remake } from "./take-in.ts";

/** The runner itself waits up to 3 seconds for an agent that is slow to stop. */
const LONGEST_END = "6 seconds";

/**
 * Asks the runner to stop what is at work and to end a run. "unread" says that it could not, because
 * the log cannot be read, and "gone" that it does not have the run.
 */
export const askToEnd = Effect.fn("askToEnd")(function* (runId: string) {
  const end = (yield* DrawingRuns).endRun(runId).pipe(
    Effect.timeoutOrElse({
      duration: LONGEST_END,
      orElse: () =>
        Effect.fail(new RunnerError({ why: "failed", message: "The run did not end in time." })),
    }),
  );
  // At the same time, or the person would wait for both limits when nothing answers.
  const both = [Effect.exit(end), Effect.exit(readLog(runId))] as const;
  const [ended, log] = yield* Effect.all(both, { concurrency: 2 });
  return yield* ended.pipe(
    Effect.as("over" as const),
    Effect.catch((error) => {
      if (error.why === "notNow") return Effect.succeed("over" as const);
      if (error.why === "notFound") return Effect.succeed("gone" as const);
      return Exit.isSuccess(log) ? fromRunner(error) : Effect.succeed("unread" as const);
    }),
  );
});

/** Reads the whole log of such a run, after the runner has ended it too. */
const catchUp = Effect.fnUntraced(function* (runId: string) {
  yield* readLog(runId);
  yield* askToEnd(runId);
  const events = yield* readLog(runId);
  const last = events.findLast(({ event }) => isPlanEvent(event));
  if (last !== undefined) yield* drawAnew(runId, last);
  yield* nothingElseWasDone(yield* (yield* Store).run(runId));
  yield* remake(new Map([[runId, events]]), runId, (run) => {
    const { endedUnread, ...seen } = run.seen;
    // Another call has read it meanwhile.
    if (endedUnread !== true) return run;
    const now = events.reduce((before, { event }) => takePlan(before, event), { ...run, seen });
    // The person ended it, also when it had gone on after an end.
    return { ...now, endedAt: run.endedAt, receipt: null, eventsSeen: events.length };
  });
  yield* keepReceipt(runId);
});

/**
 * The run as it is now, with its log read. Refuses one that was ended without its log, as long as
 * that cannot be read: an agent may still work in its folder, and nobody knows what is proved.
 */
export const readEnd = Effect.fn("readEnd")(function* (run: RunRecord) {
  if (run.seen.endedUnread !== true) return run;
  yield* catchUp(run.runId).pipe(
    Effect.tapError((error) => Effect.logWarning("An ended run has no log to read", { error })),
    Effect.catch(() =>
      notNow(
        "The log of this path cannot be read, so nobody knows how far it came.",
        `Its files are still in ${run.folder ?? "its folder"}. Take what you need from there by hand, or press “Run it again”.`,
      ),
    ),
  );
  return yield* (yield* Store).run(run.runId);
});
