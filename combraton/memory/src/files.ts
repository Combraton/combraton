// oxlint-disable effecttsgo/node-builtin-import -- Effect's own digest needs the whole file at once, and a file can be larger than the memory
import * as NodeCrypto from "node:crypto";

import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";

/** The fingerprint of a path without a readable file. Such a path never makes a memory out of date. */
export const noFile = "";

// A file changed again within this time can keep its size and its time, so its hash is not kept.
const settledAfterMs = 2000;

interface KnownFile {
  readonly stamp: string;
  readonly hash: string;
}

/** Gives the hash of a file. It reads a file again only when its size, time or number has changed. */
const makeReadHash = (fs: FileSystem.FileSystem) => {
  const known = new Map<string, KnownFile>();
  return Effect.fn("combraton.memory.readHash")(function* (real: string) {
    const info = yield* fs.stat(real);
    // Reading a pipe or a device could wait for ever.
    if (info.type !== "File") return noFile;
    const changedAt = Option.match(info.mtime, { onNone: () => 0, onSome: (at) => at.getTime() });
    const stamp = [info.size, changedAt, Option.getOrElse(info.ino, () => 0n)].join(" ");
    const before = known.get(real);
    if (before?.stamp === stamp) return before.hash;
    const hash = NodeCrypto.createHash("sha256");
    yield* Stream.runForEach(fs.stream(real), (bytes) => Effect.sync(() => hash.update(bytes)));
    const result = hash.digest("hex");
    const now = yield* Clock.currentTimeMillis;
    if (now - changedAt > settledAfterMs) known.set(real, { stamp, hash: result });
    return result;
  });
};

/** Knows where paths lead, and what lies inside of a project's folder. */
const makePlaces = (fs: FileSystem.FileSystem, path: Path.Path) => {
  /** Where a path really is, after all links. The part that does not exist stays as it is written. */
  const realPlace = (place: string): Effect.Effect<string> =>
    fs.realPath(place).pipe(
      Effect.catch(() => {
        const parent = path.dirname(place);
        if (parent === place) return Effect.succeed(place);
        return Effect.map(realPlace(parent), (real) => path.join(real, path.basename(place)));
      }),
    );

  const pathIn = (folder: string, place: string) => {
    const relative = path.relative(folder, place);
    const outside = relative === ".." || relative.startsWith(`..${path.sep}`);
    return relative === "" || outside || path.isAbsolute(relative) ? undefined : relative;
  };

  /**
   * Each path as it is kept, from the project's folder on, or nothing when it is written as a place
   * outside. Reads no links: `insidePaths` does.
   */
  const keptPaths = Effect.fn("combraton.memory.keptPaths")(function* (
    folder: string,
    named: readonly string[],
  ) {
    const realFolder = yield* realPlace(folder);
    return named.map((name) => {
      const place = path.resolve(folder, name);
      const inside = pathIn(folder, place) ?? pathIn(realFolder, place);
      return inside?.includes("\0") ? undefined : inside?.replaceAll(path.sep, "/");
    });
  });

  /** The paths that stay inside of the project, also after all links. */
  const insidePaths = Effect.fn("combraton.memory.insidePaths")(function* (
    folder: string,
    named: readonly string[],
  ) {
    const realFolder = yield* realPlace(folder);
    const kept = (yield* keptPaths(folder, named)).filter((name) => name !== undefined);
    return yield* Effect.filter(kept, (name) =>
      Effect.map(
        realPlace(path.join(folder, name)),
        (real) => pathIn(realFolder, real) !== undefined,
      ),
    );
  });

  return { realPlace, pathIn, keptPaths, insidePaths };
};

/** Looks at the files of a project, always inside the folder that the caller names. */
export const makeProjectFiles = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const readHash = makeReadHash(fs);
  const { realPlace, pathIn, keptPaths, insidePaths } = makePlaces(fs, path);

  /** The fingerprint of what each path holds now. A file is only read again when it looks changed. */
  const fingerprints = Effect.fn("combraton.memory.fingerprints")(function* (
    folder: string,
    paths: Iterable<string>,
  ) {
    const realFolder = yield* realPlace(folder);
    const found = yield* Effect.forEach(
      new Set(paths),
      Effect.fnUntraced(function* (name) {
        const real = yield* realPlace(path.join(folder, name));
        if (pathIn(realFolder, real) === undefined) return [name, noFile] as const;
        return [name, yield* Effect.orElseSucceed(readHash(real), () => noFile)] as const;
      }),
      { concurrency: 16 },
    );
    return new Map(found);
  });

  return { keptPaths, insidePaths, fingerprints };
});

/** What `makeProjectFiles` gives. */
export type ProjectFiles = Effect.Success<typeof makeProjectFiles>;
