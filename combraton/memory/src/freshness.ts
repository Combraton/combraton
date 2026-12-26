import * as Effect from "effect/Effect";

import { noFile, type ProjectFiles } from "./files.ts";
import type { Memory } from "./memory.ts";

/** Makes the comparison of what each memory names with what is in the project's folder now. */
export const makeFreshnessOf = ({ fingerprints }: ProjectFiles) => {
  const inFolder = Effect.fnUntraced(function* (folder: string, memories: readonly Memory[]) {
    // A file that was not there when the memory was saved says nothing about its age.
    const known = memories.map((memory) => ({
      memory,
      files: memory.files.filter(({ hash }) => hash !== noFile),
    }));
    const paths = known.flatMap(({ files }) => files.map(({ path }) => path));
    const current = yield* fingerprints(folder, paths);
    return known.map(({ memory, files }) => {
      const changedFiles = files
        .filter(({ path, hash }) => current.get(path) !== hash)
        .map(({ path }) => path);
      return { memory, maybeOutdated: changedFiles.length > 0, changedFiles };
    });
  });

  /** `runFolders` has the runs whose notes are about the files in another folder than `folder`. */
  return Effect.fn("combraton.memory.freshnessOf")(function* (
    folder: string,
    memories: readonly Memory[],
    runFolders: ReadonlyMap<string, string> = new Map(),
  ) {
    const byFolder = Map.groupBy(
      memories,
      ({ source: { runId } }) => runFolders.get(runId ?? "") ?? folder,
    );
    const checked = yield* Effect.forEach(byFolder, ([where, some]) => inFolder(where, some));
    const place = new Map(memories.map((memory, index) => [memory, index]));
    return checked
      .flat()
      .toSorted((a, b) => (place.get(a.memory) ?? 0) - (place.get(b.memory) ?? 0));
  });
};

/** What `makeFreshnessOf` gives. */
export type FreshnessOf = ReturnType<typeof makeFreshnessOf>;
