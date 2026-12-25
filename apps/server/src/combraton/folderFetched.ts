// Submodules that a command fetched into the folder of a run: whole repositories, so an agent can keep
// work in one that no file shows.
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { failed, git, type Place } from "./folderGit.ts";
import { lockRepository } from "./folderRepository.ts";

const knownFile = (run: Place) => `${run.gitDir}/combraton-fetched`;

/** Every commit that a repository knows or knew by a name, also in a stash. */
const everything = ["--all", "--reflog"];

/** Turns pushing off in these repositories, and remembers what is in them before an agent works. */
export const acceptFetched = Effect.fn("combraton.folders.acceptFetched")(
  function* (run: Place, folders: readonly string[]) {
    if (folders.length === 0) return;
    const fs = yield* FileSystem.FileSystem;
    for (const cwd of folders) {
      yield* lockRepository(run, cwd);
      const commits = yield* git({ cwd, args: ["rev-list", "--no-walk", ...everything] });
      yield* fs.writeFileString(knownFile(run), commits, { flag: "a" });
    }
  },
  Effect.catchTags({
    PlatformError: (cause) =>
      Effect.fail(failed("The list of fetched submodules could not be written.", cause)),
  }),
);

/** Whether one of these repositories has commits or a stash that nobody else may have. */
export const holdsOwnCommits = Effect.fn("combraton.folders.holdsOwnCommits")(
  function* (run: Place, folders: readonly string[]) {
    if (folders.length === 0) return false;
    const fs = yield* FileSystem.FileSystem;
    const file = knownFile(run);
    const known = (yield* fs.exists(file)) ? yield* fs.readFileString(file) : "";
    // The list is of all repositories together, so each one lacks some of these commits.
    const stdin = known.replaceAll(/^(?=.)/gm, "^");
    const args = ["rev-list", "--ignore-missing", "--max-count=1", ...everything];
    const has = (cwd: string) =>
      git({ cwd, args: [...args, "--not", "--remotes", "--stdin"], stdin }).pipe(
        Effect.map((commit) => commit !== ""),
      );
    return (yield* Effect.filter(folders, has)).length > 0;
  },
  Effect.catchTags({
    PlatformError: (cause) =>
      Effect.fail(failed("The list of fetched submodules could not be read.", cause)),
  }),
);
