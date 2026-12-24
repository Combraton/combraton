import { CommandEnvironment } from "@combraton/runner";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { layerCommandEnvironment } from "./commandEnvironment.ts";

it.effect("holds what the person has now, and nothing that is only for the server", () => {
  const server: Record<string, string> = {
    PATH: "/usr/bin",
    REPORT: "1",
    GIT_EDITOR: "vi",
    PORT: "4773",
    GIT_DIR: ".git",
    GIT_INDEX_FILE: "index",
    ELECTRON_RUN_AS_NODE: "1",
    COMBRATON_HOME: "/home",
    VITE_URL: "x",
    TMUX_PANE: "%9",
  };
  return Effect.gen(function* () {
    const { current } = yield* CommandEnvironment;
    expect(yield* current).toEqual({ PATH: "/usr/bin", REPORT: "1", GIT_EDITOR: "vi" });
    // The app reads the PATH of the person again while it runs.
    server.PATH = "/new:/usr/bin";
    expect(yield* current).toMatchObject({ PATH: "/new:/usr/bin" });
  }).pipe(
    Effect.provide(
      layerCommandEnvironment.pipe(Layer.provide(Layer.succeed(HostProcess.Environment, server))),
    ),
  );
});
