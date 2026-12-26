import type { CallError } from "@combraton/drawing/views";
import type { RunnerError } from "@combraton/runner";
import { RunBranches } from "@combraton/server";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";
import * as Semaphore from "effect/Semaphore";

import type * as ServerConfig from "../config.ts";
import type * as GitManager from "../git/GitManager.ts";
import type * as SourceControlProviderRegistry from "../sourceControl/SourceControlProviderRegistry.ts";
import type * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { keepBranch, lookAtBranch } from "./branchKeep.ts";
import { failed } from "./folderGit.ts";
import { removeOldFolders } from "./pullRequestFolder.ts";
import { lookAtRemote } from "./pullRequestLook.ts";
import { openPullRequest } from "./pullRequestOpen.ts";

type Needs =
  | FileSystem.FileSystem
  | Path.Path
  | ServerConfig.ServerConfig
  | VcsProcess.VcsProcess
  | GitVcsDriver.GitVcsDriver
  | GitManager.GitManager
  | SourceControlProviderRegistry.SourceControlProviderRegistry;

const make = Effect.gen(function* () {
  const context = yield* Effect.context<Needs>();
  const cannotUse = (cause: unknown) => Effect.fail(failed("The folder could not be used.", cause));
  type Fails = CallError | RunnerError | PlatformError.PlatformError;
  const run = <A>(work: Effect.Effect<A, Fails, Needs>) =>
    work.pipe(Effect.catchTags({ PlatformError: cannotUse }), Effect.provideContext(context));
  // Two at once could give one name to two branches, or remove the folder that the other pushes from.
  const oneByOne = yield* Semaphore.make(1);
  // While one is sent, its folder is in use, and the next look comes soon enough.
  const tidyUp = (projectFolder: string) =>
    oneByOne.withPermitsIfAvailable(1)(removeOldFolders(projectFolder));
  return RunBranches.of({
    look: Effect.fn("RunBranches.look")(
      (which) => Effect.andThen(tidyUp(which.projectFolder), lookAtBranch(which)),
      run,
    ),
    keep: Effect.fn("RunBranches.keep")((what) => oneByOne.withPermits(1)(keepBranch(what)), run),
    lookAtRemote: Effect.fn("RunBranches.lookAtRemote")(lookAtRemote, run),
    open: Effect.fn("RunBranches.open")(
      (what) => oneByOne.withPermits(1)(openPullRequest(what)),
      run,
    ),
  });
});

/** Makes branches and pull requests of runs, with the git and the accounts that the app itself uses. */
export const layerRunBranches = Layer.effect(RunBranches, make).pipe(
  Layer.provide(VcsProcess.layer),
);
