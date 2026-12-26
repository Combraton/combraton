import { CommandEnvironment } from "@combraton/runner";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { unsetInheritedRepositoryEnv } from "../vcs/VcsProcess.ts";

// What the app's own terminal leaves out too: a dev server of the person must not take our port, and
// their tools must not think that they run in the terminal that this server was started from.
const OURS = /^(COMBRATON_|VITE_|ELECTRON_|TMUX|ZELLIJ|(PORT|STY|WINDOW)$)/i;

/** The environment of the server without what is only for the server, for the person's commands. */
export const layerCommandEnvironment = Layer.effect(
  CommandEnvironment,
  Effect.gen(function* () {
    const server = yield* HostProcess.Environment;
    const platform = yield* HostProcess.Platform;
    return {
      current: Effect.sync(() => {
        const git = unsetInheritedRepositoryEnv(server, platform);
        return Object.fromEntries(
          Object.entries(server).filter(([name]) => !OURS.test(name) && !(name in git)),
        );
      }),
    };
  }),
);
