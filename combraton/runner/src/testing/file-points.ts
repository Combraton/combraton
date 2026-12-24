// The fakes keep a point as a copy of the files, and its `ref` is the folder of that copy. So one
// fake understands the points of the other.
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import type * as PlatformError from "effect/PlatformError";

import { RunnerError } from "../errors.ts";
import type { FilePoint } from "../folders.ts";
import { readFolder, readKeptFiles, writeFolder } from "./folder-files.ts";

/** What a fake answers when a folder cannot be read or written. */
export const folderProblem = (cause: PlatformError.PlatformError) =>
  new RunnerError({ why: "folderMissing", message: "The folder cannot be used.", cause });

/** Copies the files of a folder into a new folder inside `parent`. */
export const savePointOf = Effect.fn("savePointOf")(function* (parent: string, folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const files = yield* readKeptFiles(folder);
  const ref = yield* fs.makeTempDirectory({ directory: parent, prefix: "point-" });
  yield* writeFolder(ref, files);
  const point: FilePoint = { folder, ref };
  return point;
}, Effect.mapError(folderProblem));

/** The files of a point. */
export const filesAt = Effect.fn("filesAt")(function* ({ ref }: FilePoint) {
  const fs = yield* FileSystem.FileSystem;
  if (!(yield* fs.exists(ref).pipe(Effect.mapError(folderProblem)))) {
    return yield* new RunnerError({ why: "notFound", message: "This saved point is gone." });
  }
  return yield* readFolder(ref).pipe(Effect.mapError(folderProblem));
});
