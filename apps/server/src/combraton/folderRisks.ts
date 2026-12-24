// What a merge would do to the person's folder that no list of files shows.
import type { MergeRisks } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { type Difference, differenceOf, patchesOf, seenFrom } from "./folderDifference.ts";
import { commitOf, objectsIn, type Place, placeOf } from "./folderGit.ts";
import { countedIn, treeOfNow } from "./folderPoints.ts";
import { type RunRepository, runOf } from "./folderRepository.ts";
import { changedSubmodules } from "./folderSubmodules.ts";

/** How many more times each line of a file is there after a patch. Below 0, some are gone. */
const countLines = (patch: string) => {
  const counts = new Map<string, number>();
  let isHeader = true;
  for (const line of patch.split("\n")) {
    // A line of a file always has a sign before it, so none of them looks like these two.
    if (line.startsWith("diff --git ")) isHeader = true;
    if (line.startsWith("@@ ")) isHeader = false;
    const [sign, text] = [line.slice(0, 1), line.slice(1)];
    if (isHeader || (sign !== "+" && sign !== "-")) continue;
    counts.set(text, (counts.get(text) ?? 0) + (sign === "+" ? 1 : -1));
  }
  return counts;
};

/** Files share lines like `}`. One fewer of them says nothing about the person's own lines. */
const hasWords = (line: string) => /[\p{L}\p{N}]/u.test(line);

/** Whether lines are gone that the person had added. When git shows no lines, they may be. */
const losesLines = (persons: string | null, runs: string | null) => {
  if (persons === null || runs === null) return true;
  const after = countLines(runs);
  return [...countLines(persons)].some(
    ([line, more]) => more > 0 && hasWords(line) && (after.get(line) ?? 0) < 0,
  );
};

/** Compares the person's last commit, their files at the start of the run, and what it made of them. */
const findLost = Effect.fnUntraced(function* (
  run: RunRepository,
  tree: string,
  changed: readonly Difference[],
  counts: (file: Difference) => boolean,
) {
  const committed = yield* commitOf(run.top, `${run.start}^1`);
  const open = committed === null ? [] : yield* differenceOf(run, committed, run.start);
  const openNow = new Map(open.map((file) => [file.path, file]));
  const added = new Set(changed.map(({ from, to }) => (from === null ? to?.content : undefined)));
  // The same content under a new name is still there.
  const isRenamed = ({ from, to }: Difference) => to === null && added.has(from?.content);
  const both = changed.filter((file) => counts(file) && openNow.has(file.path) && !isRenamed(file));
  if (committed === null || both.length === 0) return { linesLost: [], filesLost: [] };
  const persons = yield* patchesOf(run, committed, run.start, open);
  const runs = yield* patchesOf(run, run.start, tree, changed);
  const isGone = ({ path, to }: Difference) => to === null && openNow.get(path)?.from === null;
  const names = (files: readonly Difference[]) => files.map(({ path }) => seenFrom(run, path));
  return {
    filesLost: names(both.filter(isGone)),
    linesLost: names(
      both.filter(
        (file) =>
          !isGone(file) && losesLines(persons.get(file.path) ?? null, runs.get(file.path) ?? null),
      ),
    ),
  };
});

/** Whether the person's files are others than at the start, apart from those that the run changed. */
const hasMovedOn = Effect.fnUntraced(function* (
  run: RunRepository,
  now: string,
  changed: readonly Difference[],
  counts: (file: Difference) => boolean,
) {
  const ofRun = new Set(changed.map(({ path }) => path));
  const files = yield* differenceOf(run, run.start, now);
  // The files of a submodule do not count, but another commit there is another state of the project.
  const isRepository = ({ from, to }: Difference) => (to ?? from)?.mode === "160000";
  return files.some((file) => isRepository(file) || (counts(file) && !ofRun.has(file.path)));
});

/** The person's files as they are now. New objects go into the run's repository, never into theirs. */
const personsTree = Effect.fnUntraced(function* (run: Place, projectFolder: string) {
  const project = yield* placeOf(projectFolder);
  const env = yield* objectsIn(run.objects, [project.objects]);
  return yield* treeOfNow(project, { env });
});

/** Looks at what a merge would do that the list of files does not say. It changes nothing. */
export const mergeRisks = Effect.fn("combraton.folders.mergeRisks")(function* (merge: {
  readonly folder: string;
  readonly projectFolder: string;
}) {
  const run = yield* runOf(merge.folder);
  const counts = yield* countedIn(run);
  const both = { concurrency: 2 } as const;
  // Each looks at every file of a folder, and the person waits for them.
  const trees = [treeOfNow(run), personsTree(run, merge.projectFolder)] as const;
  const [tree, now] = yield* Effect.all(trees, both);
  const changed = yield* differenceOf(run, run.start, tree);
  const inside = (yield* changedSubmodules(run)).map((path) => seenFrom(run, path));
  const submodules = inside.length === 0 ? {} : { submodulesChanged: inside };
  if (!changed.some(counts)) {
    const nothing = { linesLost: [], filesLost: [], hasMovedOn: false };
    return { ...nothing, ...submodules } satisfies MergeRisks;
  }
  const looks = [
    findLost(run, tree, changed, counts),
    hasMovedOn(run, now, changed, counts),
  ] as const;
  const [lost, movedOn] = yield* Effect.all(looks, both);
  return { ...lost, ...submodules, hasMovedOn: movedOn } satisfies MergeRisks;
});
