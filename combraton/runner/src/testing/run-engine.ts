import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";

import { RunEngine } from "../drawing-runs.ts";
import { runDrawing } from "../run-drawing.ts";
import { RunWork } from "../run-work.ts";

/**
 * An engine for tests that keeps nothing. Closing its layer and building it again on the same
 * events is a restart of the app: `start` with the same input then goes on.
 */
export const layerRunEngineInMemory = Layer.effect(
  RunEngine,
  Effect.gen(function* () {
    const work = yield* RunWork;
    const scope = yield* Effect.scope;
    const wakes = new Map<string, Queue.Queue<void>>();
    return RunEngine.of({
      start: Effect.fnUntraced(function* (input) {
        if (wakes.has(input.runId)) return;
        const wake = yield* Queue.unbounded<void>();
        wakes.set(input.runId, wake);
        yield* runDrawing({
          move: () => work.move(input),
          sleep: () => Queue.take(wake),
        }).pipe(
          Effect.catch((error) => Effect.logError("A run broke off", error)),
          Effect.forkIn(scope),
        );
      }),
      wake: (runId) => {
        const wake = wakes.get(runId);
        return wake === undefined ? Effect.void : Effect.asVoid(Queue.offer(wake, undefined));
      },
    });
  }),
);
