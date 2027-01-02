// Looks at the files of a run as they are now, again and again. Git writes every changed file down for
// it, so each run has a place for that beside its own objects, which keeps only what the newest look
// needs. The points that a step saves are never written there.
import * as KeyedLock from "@combraton-base/shared/KeyedLock";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { lookAt } from "./folderDisk.ts";
import { failed, gitNames, looksPrefix, objectsIn, type Place } from "./folderGit.ts";
import { treeOfNow } from "./folderPoints.ts";

/** The name that `makeTempDirectory` gives. Whatever else begins like it is not ours. */
const isName = (name: string) =>
  name.startsWith(looksPrefix) && /^[A-Za-z0-9]{6}$/.test(name.slice(looksPrefix.length));

/** A link that somebody put there leads to files of theirs, so it is no folder of ours. */
const isRealFolder = (place: string) =>
  Effect.tryPromise({
    try: async () => (await lookAt(place))?.isDirectory() === true,
    catch: (cause) => failed("The files of a look could not be read.", cause),
  });

const looksIn = Effect.fnUntraced(function* (run: Place) {
  const path = yield* Path.Path;
  const names = yield* (yield* FileSystem.FileSystem).readDirectory(run.gitDir);
  const places = names.filter(isName).map((name) => path.join(run.gitDir, name));
  return yield* Effect.filter(places, isRealFolder);
});

/** What git needs to read the objects of a run, those of its looks and those of `sources`. */
export const readingLooks = Effect.fn("combraton.folders.readingLooks")(function* (
  run: Place,
  sources: readonly string[],
) {
  const all = [...sources, ...(yield* looksIn(run))];
  return all.length === 0 ? {} : yield* objectsIn(run.objects, all);
});

/** Git puts a file over 512 MB into a pack, and one file cannot be taken out of that. */
const hasPack = Effect.fnUntraced(function* (place: string) {
  const fs = yield* FileSystem.FileSystem;
  const packs = (yield* Path.Path).join(place, "pack");
  return (yield* fs.exists(packs)) && (yield* fs.readDirectory(packs)).length > 0;
});

/** Takes away every object that this tree does not need, and all that Git LFS wrote. */
const keepOnly = Effect.fnUntraced(function* (run: Place, place: string, tree: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const env = yield* objectsIn(place, [run.objects]);
  const args = ["ls-tree", "-r", "-t", "-z", "--full-tree", tree];
  const lines = yield* gitNames({ cwd: run.top, env, args });
  // Each line is `<mode> <kind> <name of the content>`, a tab and the path.
  const needed = new Set(lines.map((line) => line.split("\t", 1)[0]?.split(" ")[2]));
  needed.add(tree);
  yield* fs.remove(path.join(place, "lfs"), { recursive: true, force: true });
  for (const start of (yield* fs.readDirectory(place)).filter((name) =>
    /^[0-9a-f]{2}$/.test(name),
  )) {
    const folder = path.join(place, start);
    if (!(yield* isRealFolder(folder))) continue;
    const old = (yield* fs.readDirectory(folder)).filter((rest) => !needed.has(start + rest));
    yield* Effect.forEach(old, (rest) => fs.remove(path.join(folder, rest), { force: true }));
  }
});

/** The looks of all runs, one at a time for each. */
export const makeLooks = Effect.gen(function* () {
  const oneByOne = yield* KeyedLock.make<string>();
  const made = new Set<string>();

  /** The place of the last look, so that git writes only what is new, or else a new one. */
  const placeFor = Effect.fnUntraced(function* (run: Place) {
    const fs = yield* FileSystem.FileSystem;
    let last: string | null = null;
    for (const place of yield* looksIn(run)) {
      // An app that broke down can have left one that is only half written.
      if (last === null && made.has(place) && !(yield* hasPack(place))) last = place;
      else yield* fs.remove(place, { recursive: true, force: true });
    }
    if (last !== null) return last;
    const place = yield* fs.makeTempDirectory({ directory: run.gitDir, prefix: looksPrefix });
    made.add(place);
    return place;
  });

  return {
    /** Holds up the looks at a run until this is done. What an earlier look found goes with the next. */
    alone: <A, E, R>(run: Place, work: Effect.Effect<A, E, R>) =>
      oneByOne.withLock(run.gitDir, work),
    /** The files as they are now, as a tree. */
    now: Effect.fn("combraton.folders.look")(function* (run: Place) {
      const place = yield* placeFor(run);
      const tree = yield* treeOfNow(run, { env: yield* objectsIn(place, [run.objects]) });
      yield* keepOnly(run, place, tree);
      return tree;
    }),
  };
});

/** The looks of all runs. */
export type Looks = Effect.Success<typeof makeLooks>;
