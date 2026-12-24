import { layerNotBuiltYet } from "@combraton/memory";
import { layer, layerRunnerNotBuiltYet } from "@combraton/server";
import * as Layer from "effect/Layer";

import { layerDatabase } from "./database.ts";
import { layerProjectFolders } from "./projectFolders.ts";
import { layerTelegram } from "./telegram.ts";

/** Everything of ours that runs in the app's server, put together once for all connections. */
export const layerCombraton = layerTelegram.pipe(
  Layer.provide(layer),
  Layer.provide(layerNotBuiltYet),
  Layer.provide(layerRunnerNotBuiltYet),
  Layer.provide(layerDatabase),
  // After our database, because the projects are in the one of the app.
  Layer.provide(layerProjectFolders),
);
