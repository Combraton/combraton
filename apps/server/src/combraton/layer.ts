import { layerNotBuiltYet } from "@combraton/memory";
import { layer } from "@combraton/server";
import * as Layer from "effect/Layer";

import { layerDatabase } from "./database.ts";
import { layerDrawingRunsOfApp } from "./drawingRuns.ts";
import { layerRunFolders } from "./folders.ts";

/** Everything of ours that runs in the app's server, put together once for all connections. */
export const layerCombraton = layer.pipe(
  Layer.provide(layerNotBuiltYet),
  Layer.provide(layerDrawingRunsOfApp),
  Layer.provide(layerRunFolders),
  Layer.provide(layerDatabase),
);
