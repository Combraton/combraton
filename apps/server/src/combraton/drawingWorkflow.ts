// The app's engine keeps a run going over a restart. What a run does next is not decided here.
import { runDrawing, RunEngine, RunInput, RunnerError, RunWork, Next } from "@combraton/runner";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { step, wait, workflow } from "../workflows/workflow.ts";
import { WorkflowAgentError, WorkflowAgents } from "../workflows/WorkflowAgents.ts";
import * as WorkflowEngine from "../workflows/WorkflowEngine.ts";
import { Workflows } from "../workflows/Workflows.ts";
import { RunProjects } from "./runProjects.ts";

const NAME = "drawing";

/** The version of the code that runs inside the engine. The README of the runner says when to raise it. */
export const DRAWING_VERSION = 1;

/** Every version that may still have an open run, newest last. */
const drawingWorkflows = Effect.gen(function* () {
  const work = yield* RunWork;
  const projects = yield* RunProjects;
  const move = (input: RunInput) =>
    Effect.suspend(() => {
      projects.add(input.folder, input.projectId);
      return work.move(input);
    });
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

const layerEngine = Layer.unwrap(
  Effect.map(drawingWorkflows, (definitions) => WorkflowEngine.layer(definitions)),
).pipe(Layer.provide(layerNoAgents));

const failed = (message: string) => (cause: unknown) =>
  new RunnerError({ why: "failed", message, cause });

/** Runs drawings on the app's engine, in the database it is given. No other engine may use it. */
export const layerDrawingEngine = Layer.effect(
  RunEngine,
  Effect.gen(function* () {
    const workflows = yield* Workflows;
    const random = yield* SecureRandom.SecureRandom;
    return RunEngine.of({
      start: Effect.fn("DrawingEngine.start")(function* (input) {
        yield* workflows
          .start(NAME, input, { idempotencyKey: input.runId })
          .pipe(Effect.mapError(failed("The drawing could not be started.")));
      }),
      wake: Effect.fn("DrawingEngine.wake")(function* (runId) {
        const id = Hex.encode(yield* random.randomBytes(16));
        yield* workflows
          .signal({ workflow: NAME, channel: runId }, null, { id })
          .pipe(Effect.mapError(failed("The drawing could not go on.")));
      }),
    });
  }),
).pipe(Layer.provide(layerEngine));
