import * as Context from "effect/Context";
import * as Effect from "effect/Effect";

import type { RunnerError } from "./errors.ts";
import { readHistory } from "./history.ts";
import { RunLog } from "./run-log.ts";
import type { RunInput } from "./runs.ts";

/** Keeps runs going over a restart of the app. It calls `runDrawing` for each of them. */
export class RunEngine extends Context.Service<
  RunEngine,
  {
    /**
     * The same `runId` and `part` start once. For one that is there already it does nothing. An
     * engine never opens again what came to its end, so each part of a run is a new one for it.
     */
    readonly start: (input: RunInput) => Effect.Effect<void, RunnerError>;
    /** The person decided something, so a sleeping run looks what to do. */
    readonly wake: (runId: string) => Effect.Effect<void, RunnerError>;
  }
>()("@combraton/runner/run-engine/RunEngine") {}

/** Starts the part of a run that its events have reached, or lets it go on after a restart. */
export const start = Effect.fn("DrawingRuns.start")(function* (input: RunInput) {
  const engine = yield* RunEngine;
  const { part } = readHistory(input, yield* (yield* RunLog).read(input.runId));
  yield* engine.start(part === 1 ? input : { ...input, part });
  // An answer may have been saved just before the app stopped, and nobody was woken for it. An
  // earlier part can still sleep, when the app was closed at its very end, and one call wakes one.
  yield* Effect.replicateEffect(engine.wake(input.runId), part, { discard: true });
});
