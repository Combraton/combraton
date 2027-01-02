import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";

import { runDrawing } from "../run-drawing.ts";
import { RunEngine } from "../run-engine.ts";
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
        const name = `${input.runId}/${input.part ?? 1}`;
        if (wakes.has(name)) return;
        const wake = yield* Queue.unbounded<void>();
        wakes.set(name, wake);
        yield* runDrawing({
          move: () => work.move(input),
          sleep: () => Queue.take(wake),
        }).pipe(
          Effect.catch((error) => Effect.logError("A run broke off", error)),
          Effect.forkIn(scope),
        );
      }),
      wake: (runId) => {
        const parts = [...wakes].filter(([name]) => name.startsWith(`${runId}/`));
        return Effect.forEach(parts, ([, wake]) => Queue.offer(wake, undefined), { discard: true });
      },
    });
  }),
);
