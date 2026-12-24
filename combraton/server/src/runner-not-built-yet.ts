import { DrawingRuns, RunFolders, RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

const refusal = new RunnerError({
  why: "failed",
  message: "Running a drawing is not built yet.",
});
const notBuiltYet = () => Effect.fail(refusal);

/** Stands in until the runner and its folders are built: every order to them says that it is not. */
export const layerRunnerNotBuiltYet = Layer.merge(
  Layer.succeed(DrawingRuns, {
    start: notBuiltYet,
    answer: notBuiltYet,
    stopStep: notBuiltYet,
    continueRun: notBuiltYet,
    endRun: notBuiltYet,
    events: () => Stream.fail(refusal),
  }),
  Layer.succeed(RunFolders, {
    inspect: notBuiltYet,
    create: notBuiltYet,
    save: notBuiltYet,
    restore: notBuiltYet,
    changes: notBuiltYet,
    mergeInto: notBuiltYet,
    ignoredFiles: notBuiltYet,
    remove: notBuiltYet,
  }),
);
