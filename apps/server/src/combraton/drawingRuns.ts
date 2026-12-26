import { layerDrawingRuns, layerRunLog, layerRunWork } from "@combraton/runner";
import { layerStepMemory } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import { layerFromPath } from "../persistence/Sqlite.ts";
import { layerCommandEnvironment } from "./commandEnvironment.ts";
import { layerStepRunnerAfterStart } from "./stepAfterStart.ts";

/**
 * The engine of the drawings, in a database of its own: only one engine may work in a database, and
 * the app's own one belongs to the workflows that a person writes.
 */
const layerEngine = Layer.unwrap(
  Effect.gen(function* () {
    const { stateDir } = yield* ServerConfig.ServerConfig;
    const path = yield* Path.Path;
    // The engine is large, so it loads when the server does and not with every command.
    const { layerDrawingEngine } = yield* Effect.promise(() => import("./drawingWorkflow.ts"));
    // Fresh, because the app may build the same layers for its own engine, on the other database.
    return layerDrawingEngine.pipe(
      Layer.provide(layerFromPath(path.join(stateDir, "combraton-runs.sqlite"))),
      Layer.fresh,
    );
  }),
);

/**
 * Runs drawings with the app's chats. It needs our own database, `RunFolders` and the memory.
 * After a start of the app, each open run goes on when its `start` is called once more.
 */
export const layerDrawingRunsOfApp = layerDrawingRuns.pipe(
  Layer.provide(layerEngine),
  Layer.provideMerge(layerRunWork),
  Layer.provideMerge(layerStepRunnerAfterStart),
  Layer.provide(layerCommandEnvironment),
  // The agent that draws is given memory too.
  Layer.provideMerge(layerStepMemory),
  // The memory reads in it what the person said in a run.
  Layer.provideMerge(layerRunLog),
);
