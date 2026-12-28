// In which of two paths a step was done.
import * as Effect from "effect/Effect";

import { eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";

/** The run in which a step was done. A second path took some over from the first one. */
export const whereDone = Effect.fn("whereDone")(function* ({
  runId,
  stepId,
}: {
  readonly runId: string;
  readonly stepId: string;
}) {
  const store = yield* Store;
  const run = yield* store.run(runId);
  const isTaken = run.plan.reused.some((step) => step.stepId === stepId);
  if (!isTaken || run.branchedFrom === null) return run;
  // A loop may have sent the work back to it here since.
  const isDoneHere = (yield* eventsOf(run)).some(
    ({ event }) => event.type === "stepStarted" && event.stepId === stepId,
  );
  return isDoneHere ? run : yield* store.run(run.branchedFrom.runId);
});
