// The app's real engine for tests, with made up agents. Closing it is a restart of the app.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import {
  CommandEnvironment,
  DrawingRuns,
  layerDrawingRuns,
  layerNoMemory,
  layerRunWork,
  type NumberedRunEvent,
  type RunEvent,
  RunInput,
  type RunWork,
  type StartStep,
  StepRunner,
} from "@combraton/runner";
import {
  layerFakeRunFolders,
  layerFakeStepRunner,
  layerRunLogInMemory,
} from "@combraton/runner/testing";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { layerFromPath } from "../persistence/Sqlite.ts";
import { layerDrawingEngine } from "./drawingWorkflow.ts";

/** Reads a saved run, as the engine does. */
export const readInput = Schema.decodeUnknownEffect(Schema.fromJsonString(RunInput));

/** A run as version 1 saved it. It must always be readable, so never change this text. */
export const savedByVersion1 = `{"runId":"run-1","projectId":"project-1","projectFolder":"/a project é","folder":"/runs/run-1","goal":"Tidy the list","workflow":{"format":"combraton.workflow/1","name":"Build and ask","summary":"Builds and asks","useWhen":"","blanks":[],"steps":[{"id":"build","name":"Build","after":[],"kind":"agent","agent":"claude","model":"claude-haiku-5-5","brief":"Build it","gives":"The list","files":"changes"},{"id":"ask","name":"Ask","after":["build"],"kind":"question","question":"Good?","answers":[{"say":"Yes","then":"continue"},{"say":"No","then":"end"}]}],"loops":[]},"reused":[],"note":{"stepIds":["build"],"text":"Mind the owl"},"continueChats":[]}`;

/** An engine alone, for a test that has its own answer to every move. */
const engineWith = (work: Layer.Layer<RunWork>) =>
  layerDrawingEngine.pipe(
    Layer.provide([work, layerFromPath(":memory:")]),
    Layer.provide(NodeCrypto.layer),
    Layer.fresh,
  );

const untilOf = Effect.fnUntraced(function* (runId: string, type: RunEvent["type"]) {
  const runs = yield* DrawingRuns;
  yield* runs.events(runId).pipe(
    Stream.takeUntil(({ event }) => event.type === type),
    Stream.runDrain,
  );
});

/** An app whose engine can be closed and opened again, with one run and the agents of the test. */
export const makeApp = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const parent = yield* fs.makeTempDirectoryScoped({ prefix: "an engine é " });
  const folder = path.join(parent, "a run");
  yield* fs.makeDirectory(folder);
  const saved = new Map<string, readonly NumberedRunEvent[]>();
  const started: StartStep[] = [];
  const release = Deferred.makeUnsafe<void>();
  /** Agents that end later than the others, by the name of their step. */
  const gates = new Map<string, Deferred.Deferred<void>>();
  // The chats and the saved files outlive the engine here, as they do in the app.
  const folders = yield* Layer.build(layerFakeRunFolders);
  const chats = yield* Layer.build(
    layerFakeStepRunner((step) => {
      started.push(step);
      const gate = gates.get(step.title) ?? release;
      return Effect.as(Deferred.await(gate), { result: "Built it" });
    }),
  );
  type Runner = Context.Service.Shape<typeof StepRunner>;
  /** The app, or one in which a test changes how agents start, or who does the moves. */
  const layerWith = (
    change: (runner: Runner) => Runner,
    work: Layer.Layer<RunWork> | typeof layerRunWork = layerRunWork,
  ) =>
    layerDrawingRuns.pipe(
      Layer.provideMerge(layerDrawingEngine),
      Layer.provide(work),
      Layer.provide([
        Layer.succeed(StepRunner, change(Context.get(chats, StepRunner))),
        layerRunLogInMemory(saved),
        Layer.succeedContext(folders),
        layerNoMemory,
        Layer.succeed(CommandEnvironment, { current: Effect.succeed({}) }),
        layerFromPath(path.join(parent, "runs.sqlite")),
      ]),
      Layer.provide(NodeCrypto.layer),
      Layer.fresh,
    );
  const layer = layerWith((runner) => runner);
  const input = { ...(yield* readInput(savedByVersion1)), folder };
  const events = () => (saved.get(input.runId) ?? []).map(({ event }) => event);
  const until = (type: RunEvent["type"]) => untilOf(input.runId, type);
  return { input, layer, layerWith, engineWith, saved, events, until, started, release, gates };
});
