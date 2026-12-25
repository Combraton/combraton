// Brings what a run changed into the person's folder. A mistake here costs a person their work.
import type { FolderMerge, RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import {
  type Difference,
  differenceOf,
  indexDifference,
  isSame,
  readRaw,
  seenFrom,
} from "./folderDifference.ts";
import { hasCode, hasSameLines, lookAt } from "./folderDisk.ts";
import { failed, git, objectsIn, type Place, placeOf } from "./folderGit.ts";
import { refuseSmall, refuseWithoutLfs, type SmallText } from "./folderLfs.ts";
import { lookAtDisk, type OnDisk, seenOf } from "./folderLook.ts";
import { readMerged } from "./folderMerged.ts";
import { settleBefore } from "./folderNotes.ts";
import { countedIn, scratchIndex, treeOfNow } from "./folderPoints.ts";
import {
  isOfProject,
  refuseInner,
  runOf,
  type RunRepository,
  stagedAtStart,
} from "./folderRepository.ts";
import { checkOutInto, writeFiles } from "./folderWrite.ts";

const byPath = (parts: readonly string[]) =>
  new Map(readRaw(parts).map((difference) => [difference.path, difference]));

interface Merge {
  readonly run: RunRepository;
  readonly project: Place;
  readonly files: readonly Difference[];
}

/** Compares the person's files with the start of the run, but only those that the run changed. */
const compareFiles = Effect.fnUntraced(function* (
  { run, project, files }: Merge,
  onDisk: ReadonlyMap<string, OnDisk>,
) {
  const env = { ...(yield* objectsIn(run.objects, [project.objects])), ...(yield* scratchIndex) };
  const call = { cwd: project.top, env };
  yield* git({ ...call, args: ["read-tree", run.start] });
  const stdin = files
    .filter(({ path, from }) => {
      const found = onDisk.get(path)?.kind;
      return found === "file" || (found === "nothing" && from !== null);
    })
    .map(({ path }) => `${path}\0`)
    .join("");
  yield* git({ ...call, args: ["update-index", "-z", "--add", "--remove", "--stdin"], stdin });
  return byPath(yield* indexDifference(project, run.start, env));
}, Effect.scoped);

/**
 * Files with a part that git does not see, because a filter leaves it out, as the results in a
 * notebook. No list shows this part, so the person would lose it without having seen it.
 */
const findHidden = Effect.fnUntraced(function* (
  { run, project }: Merge,
  env: NodeJS.ProcessEnv,
  paths: readonly string[],
) {
  if (paths.length === 0) return [];
  const fs = yield* FileSystem.FileSystem;
  const into = yield* fs
    .makeTempDirectoryScoped({ prefix: "combraton-start-" })
    .pipe(Effect.mapError((cause) => failed("There is no room for temporary files.", cause)));
  yield* checkOutInto({ from: project, tree: run.start, env, paths, into });
  const hasMore = async (path: string) => {
    const [here, there] = [`${project.top}/${path}`, `${into}/${path}`];
    const areFiles = (await lookAt(here))?.isFile() && (await lookAt(there))?.isFile();
    return areFiles === true && !(await hasSameLines(here, there));
  };
  return yield* Effect.filter(paths, (path) =>
    Effect.tryPromise({
      try: () => hasMore(path),
      catch: (cause) =>
        // Node reads at most 2 GB at once, and makes a text of at most 512 MB.
        hasCode(cause, "ERR_FS_FILE_TOO_LARGE", "ERR_STRING_TOO_LONG")
          ? failed(`This file is too large to merge: ${seenFrom(project, path)}`, cause)
          : failed("The files of this folder could not be read.", cause),
    }),
  );
}, Effect.scoped);

/** Whether a path is in a repository inside the project, as in a submodule. That one is not ours. */
const isInRepository = async (top: string, path: string) => {
  const names = path.split("/");
  for (let depth = 1; depth < names.length; depth += 1) {
    if ((await lookAt(`${top}/${names.slice(0, depth).join("/")}/.git`)) !== null) return true;
  }
  return false;
};

/** Says which files the person changed too, and which already are what the run made of them. */
const compare = Effect.fnUntraced(function* (merge: Merge) {
  const { run, project, files } = merge;
  const onDisk = yield* lookAtDisk(project.top, files);
  const changed = yield* compareFiles(merge, onDisk);
  const objects = yield* objectsIn(run.objects, [project.objects]);
  const staged = byPath(yield* indexDifference(project, run.start, objects));
  const stagedBefore = byPath(yield* stagedAtStart(run));
  // A file that is not new was a file of this project before, whatever is around it.
  const added = files.filter(({ from }) => from === null).map(({ path }) => path);
  const inOther = new Set(
    yield* Effect.filter(added, (path) =>
      Effect.tryPromise({
        try: () => isInRepository(project.top, path),
        catch: (cause) => failed("The files of this folder could not be read.", cause),
      }),
    ),
  );
  const isClash = ({ path, to }: Difference) => {
    const here = changed.get(path);
    if (inOther.has(path)) return true;
    if (onDisk.get(path)?.kind === "blocked") return true;
    if (here !== undefined && !isSame(here.to, to)) return true;
    const now = staged.get(path);
    const before = stagedBefore.get(path);
    if (now === undefined || isSame(now.to, to)) return false;
    return before === undefined || !isSame(now.to, before.to);
  };
  const isDone = ({ path, to }: Difference) => {
    const here = changed.get(path);
    return here !== undefined && isSame(here.to, to);
  };
  const open = files.filter((file) => !isDone(file));
  const clash = files.filter(isClash).map(({ path }) => path);
  const replaced = open
    .filter(({ path, from }) => from !== null && onDisk.get(path)?.kind === "file")
    .map(({ path }) => path)
    .filter((path) => !clash.includes(path));
  const hidden = yield* findHidden(merge, objects, replaced);
  return {
    clash: [...clash, ...hidden].toSorted(),
    open,
    seen: seenOf(onDisk),
  };
});

type WhatToMerge = Parameters<RunFolders["Service"]["mergeInto"]>[0];

/** Puts the difference between the start of a run and the files that the person saw into their folder. */
export const mergeRun = Effect.fn("combraton.folders.mergeRun")(function* ({
  folder,
  projectFolder,
  seen,
}: WhatToMerge) {
  const path = yield* Path.Path;
  const run = yield* runOf(folder);
  const project = yield* placeOf(projectFolder);
  if (!(yield* isOfProject(run, project))) {
    return yield* failed("This run belongs to another project, so it cannot be merged here.");
  }
  yield* refuseWithoutLfs(run, project);
  yield* settleBefore(run, project, seen);
  // From here on only this tree counts. Git writes the new files from it, whatever the run does now.
  const tree = yield* treeOfNow(run);
  yield* refuseInner(run, tree);
  if (tree !== seen) return { merged: false, why: "notSeen" } satisfies FolderMerge;
  const files = (yield* differenceOf(run, run.start, tree)).filter(yield* countedIn(run));
  const merge = { run, project, files };
  const home = path.dirname(run.top);
  const names = (paths: readonly string[]) => paths.map((name) => seenFrom(project, name));
  const changed = names(files.map((file) => file.path));
  const before = yield* readMerged(home, tree, project.top);
  // It went through, and nobody heard of it. What the person did with these files since is theirs.
  if (before !== null) {
    return { merged: true, files: changed, kept: before.kept } satisfies FolderMerge;
  }
  const first = yield* compare(merge);
  // Writing the new files next to the old ones takes a moment, and the person may be typing.
  const look = compare(merge);
  // With the person's own settings, because an agent can change those of the run's folder.
  const env = yield* objectsIn(run.objects, [project.objects]);
  const what = {
    home,
    from: project,
    tree,
    env,
    to: project,
    files: first.open,
    look,
    checkSmall: (small: readonly SmallText[]) => refuseSmall(run, project, small),
    isMerge: true,
  };
  const written = first.clash.length > 0 ? null : yield* writeFiles(what);
  const clash = written?.inTheWay ?? first.clash;
  if (clash.length > 0)
    return { merged: false, why: "clash", clash: names(clash) } satisfies FolderMerge;
  const kept = written?.kept ?? null;
  return { merged: true, files: changed, kept } satisfies FolderMerge;
});
