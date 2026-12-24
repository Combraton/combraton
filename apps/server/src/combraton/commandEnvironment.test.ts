import { CommandEnvironment } from "@combraton/runner";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { layerCommandEnvironment } from "./commandEnvironment.ts";

it.effect("holds what the person has, and nothing that is only for the server", () =>
  Effect.gen(function* () {
    expect(yield* CommandEnvironment).toEqual({ PATH: "/usr/bin", REPORT: "1", GIT_EDITOR: "vi" });
  }).pipe(
    Effect.provide(
      layerCommandEnvironment.pipe(
        Layer.provide(
          Layer.succeed(HostProcess.Environment, {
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
          }),
        ),
      ),
    ),
  ),
);
