// The projects of the app, for a test: one, with a folder of its own.
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Projects } from "../src/index.ts";

/** The app knows this project and no other. */
export const layerFakeProjects = (projectId: string, folder: string) =>
  Layer.succeed(Projects, {
    folderOf: (id) => Effect.succeed(id === projectId ? folder : null),
    placeOf: () => Effect.succeed({ name: "~/code/my project", kind: "own" }),
    topOf: (top) => Effect.succeed(top),
  });
