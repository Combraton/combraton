// When the changed files of a run were written last, as the disk says it.
import type { FileDifference } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

/** The time of each file by its path. One that is not there, or that nobody could look at, has none. */
export type WrittenAt = ReadonlyMap<string, Date>;

/** Asks the disk for the times of all these files. */
export const timesOf = Effect.fn("timesOf")(function* (
  folder: string,
  files: readonly FileDifference[],
) {
  const fs = yield* FileSystem.FileSystem;
  const { join } = yield* Path.Path;
  const times = new Map<string, Date>();
  yield* Effect.forEach(
    files.filter(({ how }) => how !== "removed"),
    ({ path }) =>
      fs.lstat(join(folder, path)).pipe(
        Effect.map(({ mtime }) => {
          if (Option.isSome(mtime)) times.set(path, mtime.value);
        }),
        Effect.ignore,
      ),
    { concurrency: 8, discard: true },
  );
  const found: WrittenAt = times;
  return found;
});
