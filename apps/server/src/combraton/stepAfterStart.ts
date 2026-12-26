// Keeps the steps of a run away from chats that the app is still bringing back after a restart.
import { StepRunner } from "@combraton/runner";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ServerRuntimeStartup from "../serverRuntimeStartup.ts";
import { layerStepRunner } from "./stepRunner.ts";

/**
 * The step runner, from the moment on at which the app knows which of its chats go on. Before that
 * a turn that a restart cut off looks as if it were over, and a second agent would start beside it.
 */
export const layerStepRunnerAfterStart = Layer.effect(
  StepRunner,
  Effect.gen(function* () {
    const runner = yield* StepRunner;
    const { awaitCommandReady } = yield* ServerRuntimeStartup.ServerRuntimeStartup;
    // It fails only when the app closes, and then the next start of the app goes on with the run.
    const started = Effect.catch(awaitCommandReady, () => Effect.never);
    const after = <A, E>(work: Effect.Effect<A, E>) => Effect.andThen(started, work);
    return StepRunner.of({
      startStep: flow(runner.startStep, after),
      waitForStep: flow(runner.waitForStep, after),
      requests: (step) => Stream.unwrap(Effect.as(started, runner.requests(step))),
      answerRequest: flow(runner.answerRequest, after),
      answerQuestion: flow(runner.answerQuestion, after),
      stopStep: flow(runner.stopStep, after),
      savePoint: flow(runner.savePoint, after),
      branchFrom: flow(runner.branchFrom, after),
    });
  }),
).pipe(Layer.provide(layerStepRunner));
