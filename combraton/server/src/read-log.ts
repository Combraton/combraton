// Reads the log of a run. One that hangs must not hold up the person, or the runs beside it.
import { RunLog } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { notNow } from "./errors.ts";

/** How long the log of one run may take. It is read in one go, so more means that it hangs. */
const LONGEST_READ = "5 seconds";

/** The whole log of a run. It fails also when the log does not answer. */
export const readLog = Effect.fn("readLog")(function* (runId: string) {
  return yield* (yield* RunLog).read(runId).pipe(
    Effect.timeout(LONGEST_READ),
    Effect.catchTags({
      TimeoutError: () =>
        Effect.fail(notNow("Combraton waits for the log of this run, and it does not answer.")),
    }),
  );
});
