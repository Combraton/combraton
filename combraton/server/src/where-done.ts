// In which run a step was done.
import * as Effect from "effect/Effect";

import { sourceIdOf } from "./new-run.ts";
import { eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";

/** The run in which a step was done. Another run can have taken it over, and the next one from there. */
export const whereDone = Effect.fn("whereDone")(function* ({
  runId,
  stepId,
}: {
  readonly runId: string;
  readonly stepId: string;
}) {
  const store = yield* Store;
  let run = yield* store.run(runId);
  for (;;) {
    const sourceId = sourceIdOf(run);
    const isTaken = run.plan.reused.some((step) => step.stepId === stepId);
    if (!isTaken || sourceId === null) return run;
    // A loop may have sent the work back to it here since.
    const isDoneHere = (yield* eventsOf(run)).some(
      ({ event }) => event.type === "stepStarted" && event.stepId === stepId,
    );
    if (isDoneHere) return run;
    run = yield* store.run(sourceId);
  }
});
