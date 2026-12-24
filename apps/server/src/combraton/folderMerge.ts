// Brings what a run changed into the person's folder. A mistake here costs a person their work.
import type { FolderMerge } from "@combraton/runner";
import * as Effect from "effect/Effect";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- used by plain functions beside `lookAt`
import * as NodeFSP from "node:fs/promises";

import {
  type Difference,
  differenceOf,
  indexDifference,
  isSame,
  readRaw,
  seenFrom,
} from "./folderDifference.ts";
import { failed, git, objectsIn, type Place, placeOf } from "./folderGit.ts";
import { scratchIndex, treeOfNow } from "./folderPoints.ts";
import { runOf, type RunRepository, stagedAtStart } from "./folderRepository.ts";
import { lookAt } from "./folderSwap.ts";
import { writeFiles } from "./folderWrite.ts";

/** What is in the way of a file. "blocked" is anything that a merge must not touch. */
type OnDisk = "nothing" | "file" | "blocked";

const holdsOnly = async (top: string, folder: string, removed: ReadonlySet<string>) => {
  for (const entry of await NodeFSP.readdir(`${top}/${folder}`, { withFileTypes: true })) {
    const path = `${folder}/${entry.name}`;
    const isFine = entry.isDirectory() ? await holdsOnly(top, path, removed) : removed.has(path);
    if (!isFine) return false;
  }
  return true;
};

const lookAtPath = async (
  top: string,
  { path, from, to }: Difference,
  removed: ReadonlySet<string>,
  removedFiles: ReadonlySet<string>,
): Promise<OnDisk> => {
  const names = path.split("/");
  for (let depth = 1; depth < names.length; depth += 1) {
    const parent = names.slice(0, depth).join("/");
    const found = await lookAt(`${top}/${parent}`);
    if (found === null) return "nothing";
    // A link could lead out of the folder. A file is fine only when the run took it away.
    if (!found.isDirectory()) return removed.has(parent) ? "nothing" : "blocked";
  }
  const found = await lookAt(`${top}/${path}`);
  if (found === null) return "nothing";
  if (found.isDirectory()) {
    return to !== null && (await holdsOnly(top, path, removed)) ? "nothing" : "blocked";
  }
  if (!found.isFile() && !found.isSymbolicLink()) return "blocked";
  // On a disk that does not tell `Read.md` from `read.md`, the new name shows the old file.
  const isOldName = from === null && found.nlink === 1 && removedFiles.has(`${found.ino}`);
  return isOldName ? "nothing" : "file";
};

const lookAtDisk = async (top: string, files: readonly Difference[]) => {
  const removed = new Set(files.filter(({ to }) => to === null).map(({ path }) => path));
  const removedFiles = new Set<string>();
  for (const path of removed) {
    const found = await lookAt(`${top}/${path}`);
    if (found?.isFile()) removedFiles.add(`${found.ino}`);
  }
  const onDisk = new Map<string, OnDisk>();
  for (const file of files) {
    onDisk.set(file.path, await lookAtPath(top, file, removed, removedFiles));
  }
  return onDisk;
};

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
      const found = onDisk.get(path);
      return found === "file" || (found === "nothing" && from !== null);
    })
    .map(({ path }) => `${path}\0`)
    .join("");
  yield* git({ ...call, args: ["update-index", "-z", "--add", "--remove", "--stdin"], stdin });
  return byPath(yield* indexDifference(project, run.start, env));
}, Effect.scoped);

/** Says which files the person changed too, and which already are what the run made of them. */
const compare = Effect.fnUntraced(function* (merge: Merge) {
  const { run, project, files } = merge;
  const onDisk = yield* Effect.tryPromise({
    try: () => lookAtDisk(project.top, files),
    catch: (cause) => failed("The files of the project could not be read.", cause),
  });
  const changed = yield* compareFiles(merge, onDisk);
  const objects = yield* objectsIn(run.objects, [project.objects]);
  const staged = byPath(yield* indexDifference(project, run.start, objects));
  const stagedBefore = byPath(yield* stagedAtStart(run));
  const isClash = ({ path, to }: Difference) => {
    const here = changed.get(path);
    if (onDisk.get(path) === "blocked" || (here !== undefined && !isSame(here.to, to))) return true;
    const now = staged.get(path);
    const before = stagedBefore.get(path);
    if (now === undefined || isSame(now.to, to)) return false;
    return before === undefined || !isSame(now.to, before.to);
  };
  const isDone = ({ path, to }: Difference) => {
    const here = changed.get(path);
    return here !== undefined && isSame(here.to, to);
  };
  return {
    clash: files.filter(isClash).map(({ path }) => seenFrom(project, path)),
    open: files.filter((file) => !isDone(file)),
  };
});

/** Puts the difference between the start of a run and its files now into the person's folder. */
export const mergeRun = Effect.fn("combraton.folders.mergeRun")(function* (
  folder: string,
  projectFolder: string,
) {
  const run = yield* runOf(folder);
  const project = yield* placeOf(projectFolder);
  const tree = yield* treeOfNow(run);
  const files = yield* differenceOf(run, run.start, tree);
  const nested = files.find(({ to }) => to?.mode === "160000");
  if (nested !== undefined) {
    return yield* failed(
      `The run made a git repository of its own in ${nested.path}. Remove its .git folder to merge its files.`,
    );
  }
  const merge = { run, project, files };
  const { clash, open } = yield* compare(merge);
  if (clash.length > 0) return { merged: false, clash } satisfies FolderMerge;
  // Writing the new files next to the old ones takes a moment, and the person may be typing.
  const isStillFine = Effect.map(compare(merge), (again) => again.clash.length === 0);
  const what = { from: run, tree, to: project, files: open, isStillFine };
  if (yield* writeFiles(what)) {
    return {
      merged: true,
      files: files.map(({ path }) => seenFrom(project, path)),
    } satisfies FolderMerge;
  }
  return { merged: false, clash: (yield* compare(merge)).clash } satisfies FolderMerge;
});
