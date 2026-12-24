// Writes files that git keeps into a folder of a person or a run: all of them, or none.
import type { RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import type { Difference } from "./folderDifference.ts";
import { failed, git, type Place } from "./folderGit.ts";
import { scratchIndex } from "./folderPoints.ts";
import { NotUndone, swapFiles } from "./folderSwap.ts";

const nulls = (paths: readonly string[]) => paths.map((path) => `${path}\0`).join("");

/** Checks files of a tree out into any folder, with the line ends and filters of the repository. */
export const checkOutInto = Effect.fn("combraton.folders.checkOutInto")(function* (files: {
  readonly from: Place;
  readonly tree: string;
  readonly paths: readonly string[];
  readonly into: string;
  readonly env?: NodeJS.ProcessEnv;
}) {
  const { from, tree, paths, into } = files;
  if (paths.length === 0) return;
  const index = yield* scratchIndex;
  const env = { ...files.env, ...index, GIT_DIR: from.gitDir, GIT_WORK_TREE: into };
  yield* git({ cwd: into, env, args: ["read-tree", tree] });
  const trouble = "Not all files could be written. Is the disk full?";
  const args = ["checkout-index", "-z", "--stdin"];
  yield* git({ cwd: into, env, args, stdin: nulls(paths), trouble });
}, Effect.scoped);

const isNotUndone = Schema.is(NotUndone);

const nothingChanged = (cause: unknown) =>
  failed("The files could not be written, so nothing was changed.", cause);

/** What to write, and where. */
export interface FilesToWrite<R> {
  /** The repository that has the new files. */
  readonly from: Place;
  readonly tree: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly to: Place;
  readonly files: readonly Difference[];
  /** Looks once more, right before the first file is touched. `false` stops everything. */
  readonly isStillFine?: Effect.Effect<boolean, RunnerError, R>;
}

const makeWorkFolder = Effect.fnUntraced(function* (top: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  // On the same disk as the files, so that a rename is enough. Git does not show it to the person.
  const work = yield* fs.makeTempDirectory({ directory: top, prefix: ".combraton-" });
  yield* fs.writeFileString(path.join(work, ".gitignore"), "*\n");
  yield* fs.makeDirectory(path.join(work, "new"));
  return work;
});

/** Writes the files and removes those that should be gone. Gives `false` when it did nothing. */
export const writeFiles = Effect.fn("combraton.folders.writeFiles")(function* <R = never>(
  what: FilesToWrite<R>,
) {
  const { from, tree, env = {}, to, files, isStillFine = Effect.succeed(true) } = what;
  if (files.length === 0) return true;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const put = files.filter((file) => file.to !== null).map((file) => file.path);
  const remove = files.filter((file) => file.to === null).map((file) => file.path);
  let hasOldFiles = false;
  const swapFailed = (cause: unknown) => {
    if (!isNotUndone(cause)) return nothingChanged(cause);
    hasOldFiles = true;
    return failed(`Writing failed halfway. The old files are in ${cause.work}/old`, cause);
  };

  return yield* Effect.acquireUseRelease(
    makeWorkFolder(to.top).pipe(Effect.mapError(nothingChanged)),
    (work) =>
      Effect.gen(function* () {
        yield* checkOutInto({ from, tree, env, paths: put, into: path.join(work, "new") });
        if (!(yield* isStillFine)) return false;
        const swap = { top: to.top, work, put, remove, stays: path.resolve(to.top, to.prefix) };
        yield* Effect.tryPromise({ try: () => swapFiles(swap), catch: swapFailed }).pipe(
          Effect.uninterruptible,
        );
        return true;
      }),
    (work) =>
      hasOldFiles
        ? Effect.void
        : fs.remove(work, { recursive: true, force: true }).pipe(Effect.ignore),
  );
});
