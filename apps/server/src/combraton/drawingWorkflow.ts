// The app's engine keeps a run going over a restart. What a run does next is not decided here.
import { runDrawing, RunEngine, RunInput, RunnerError, RunWork, Next } from "@combraton/runner";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { step, wait, workflow } from "../workflows/workflow.ts";
import { WorkflowAgentError, WorkflowAgents } from "../workflows/WorkflowAgents.ts";
import * as WorkflowEngine from "../workflows/WorkflowEngine.ts";
import { Workflows } from "../workflows/Workflows.ts";

const NAME = "drawing";

/** The version of the code that runs inside the engine. The README of the runner says when to raise it. */
export const DRAWING_VERSION = 1;

/** Every version that may still have an open run, newest last. */
const drawingWorkflows = Effect.fnUntraced(function* (closing: Deferred.Deferred<void>) {
  const work = yield* RunWork;
  // The engine waits up to 15 seconds for a move at work before it closes. An agent works longer
  // than that, so the run is put to sleep instead, and `start` wakes it after a restart.
  const asleep = Effect.as(Deferred.await(closing), "wait" as const);
  const move = (input: RunInput) => Effect.raceFirst(work.move(input), asleep);
  return [
    workflow(
      NAME,
      {
        version: DRAWING_VERSION,
        payload: RunInput,
        // A move fails only when its events could not be saved. Trying again is always safe.
        resumeAfter: ["5 seconds", "30 seconds", "5 minutes", "20 minutes", "80 minutes"],
      },
      (input) =>
        runDrawing({
          move: (name) => step(name, { returns: Next }, move(input)),
          sleep: (name) => wait(name, { returns: Schema.Null, channel: input.runId }),
        }),
    ),
  ];
});

const noAgents = Effect.fn("DrawingEngine.noAgents")(function* () {
  return yield* new WorkflowAgentError({ reason: "Drawings start their agents themselves." });
});
const layerNoAgents = Layer.succeed(
  WorkflowAgents,
  WorkflowAgents.of({
    start: noAgents,
    result: noAgents,
    interrupt: noAgents,
  }),
);

const layerEngine = (closing: Deferred.Deferred<void>) =>
  Layer.unwrap(
    Effect.map(drawingWorkflows(closing), (definitions) => WorkflowEngine.layer(definitions)),
  ).pipe(Layer.provide(layerNoAgents));

const failed = (message: string) => (cause: unknown) =>
  new RunnerError({ why: "failed", message, cause });

const makeEngine = Effect.fnUntraced(function* (closing: Deferred.Deferred<void>) {
  const workflows = yield* Workflows;
  const random = yield* SecureRandom.SecureRandom;
  // This is built after the engine, so it closes first.
  yield* Effect.addFinalizer(() => Deferred.succeed(closing, undefined));
  return RunEngine.of({
    start: Effect.fn("DrawingEngine.start")(
      function* (input) {
        const { part = 1 } = input;
        const idempotencyKey = part === 1 ? input.runId : `${input.runId}/${part}`;
        const { runId } = yield* workflows.start(NAME, input, { idempotencyKey });
        const { run } = yield* workflows.get(runId);
        // The engine gave up, because the events of a move could not be saved for a long time.
        if (run.status === "paused") yield* workflows.resume(runId);
      },
      Effect.mapError(failed("The drawing could not be started.")),
    ),
    wake: Effect.fn("DrawingEngine.wake")(function* (runId) {
      const id = Hex.encode(yield* random.randomBytes(16));
      yield* workflows
        .signal({ workflow: NAME, channel: runId }, null, { id })
        .pipe(Effect.mapError(failed("The drawing could not go on.")));
    }),
  });
});

/**
 * Runs drawings on the app's engine, in the database it is given. No other engine may use it. After
 * a start of the app, an open run goes on when it is started and woken once more.
 */
export const layerDrawingEngine = Layer.unwrap(
  Effect.sync(() => {
    const closing = Deferred.makeUnsafe<void>();
    return Layer.effect(RunEngine, makeEngine(closing)).pipe(Layer.provide(layerEngine(closing)));
  }),
);
