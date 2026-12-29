// Ends a run that its schedule started when it has worked for as long as the person allowed.
import * as Effect from "effect/Effect";

import type { RunRecord } from "./records.ts";
import { endRun } from "./runs.ts";
import type { LimitedRun } from "./schedule-records.ts";
import { addWorked } from "./schedule-store.ts";
import { Store } from "./store.ts";

const MINUTE = 60_000;

/**
 * Whether something works in a run now: a command, an agent, or what gets its folder ready. While it
 * only waits for the person, or stands still, its time stands still too.
 */
export const isAtWork = ({ view, trouble, endedAt }: RunRecord) => {
  if (trouble !== null || endedAt !== null) return false;
  if (view === null || view.state === "running") return true;
  return view.steps.some(({ state }) => state === "working");
};

/** Counts the time that passed since the last look, and ends the run when it is too much. */
export const countWork = Effect.fn("countWork")(function* (
  { runId, minutes, workedMs }: LimitedRun,
  passedMs: number,
) {
  const store = yield* Store;
  const works = isAtWork(yield* store.run(runId));
  const worked = works && passedMs > 0 ? yield* addWorked(runId, passedMs) : workedMs;
  if (worked < minutes * MINUTE) return;
  // Before the end, so that no page ever says that the person ended it.
  yield* store.changeRun(runId, (run) => ({
    ...run,
    seen: { ...run.seen, endedAtLimit: minutes },
  }));
  yield* endRun({ runId });
});
