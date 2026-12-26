import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

const BLOCK = 512n;

// A file that also has a name elsewhere stays there, so removing it here gives nothing back.
const bytesOf = ({ type, nlink, blocks, size }: FileSystem.File.Info): number => {
  if (type !== "File" || Option.getOrElse(nlink, () => 1n) > 1n) return 0;
  return Number(Option.match(blocks, { onNone: () => size, onSome: (count) => count * BLOCK }));
};

/** About how much the disk gets back without this folder, or `null` when nobody can say it soon. */
export const sizeOf = Effect.fn("sizeOf")(
  function* (folder: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const names = yield* fs.readDirectory(folder, { recursive: true });
    const sizes = yield* Effect.forEach(
      names,
      (name) =>
        // What a link leads to stays.
        fs.lstat(path.join(folder, name)).pipe(
          Effect.map(bytesOf),
          // It went away meanwhile.
          Effect.orElseSucceed(() => 0),
        ),
      { concurrency: 32 },
    );
    return sizes.reduce((all, one) => all + one, 0);
  },
  Effect.timeout("20 seconds"),
  Effect.orElseSucceed(() => null),
);
