// Writes files that git keeps into a folder of a person or a run: all of them, or none.
// oxlint-disable effecttsgo/node-builtin-import -- used by plain functions beside `lookAt`
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import type { RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import type { Difference } from "./folderDifference.ts";
import { hasCode, lookAt, seenAt } from "./folderDisk.ts";
import { askGit, cannotWrite, failed, git, type Place } from "./folderGit.ts";
import { type SmallText, smallTextsIn, unlinkLargeFiles } from "./folderLfs.ts";
import { settleRun, workPrefix, writeNote } from "./folderNotes.ts";
import { scratchIndex } from "./folderPoints.ts";
import { newerFiles, swapFiles, type SwapNote } from "./folderSwap.ts";

const nulls = (paths: readonly string[]) => paths.map((path) => `${path}\0`).join("");

/**
 * Checks files of a tree out into any folder, with the line ends and filters of the repository. It
 * gives those of which there is only the small text of Git LFS.
 */
export const checkOutInto = Effect.fn("combraton.folders.checkOutInto")(function* (files: {
  readonly from: Place;
  readonly tree: string;
  readonly paths: readonly string[];
  readonly into: string;
  readonly env?: NodeJS.ProcessEnv;
}) {
  const { from, tree, paths, into } = files;
  if (paths.length === 0) return [];
  const index = yield* scratchIndex;
  const env: NodeJS.ProcessEnv = {
    ...files.env,
    ...index,
    GIT_DIR: from.gitDir,
    GIT_WORK_TREE: into,
  };
  yield* git({ cwd: into, env, args: ["read-tree", tree] });
  const args = ["checkout-index", "-z", "--stdin"];
  const { exitCode, stderr } = yield* askGit({ cwd: into, env, args, stdin: nulls(paths) });
  if (exitCode !== 0) return yield* cannotWrite(stderr);
  const { GIT_OBJECT_DIRECTORY: objects } = env;
  if (objects !== undefined) yield* unlinkLargeFiles(objects);
  return yield* smallTextsIn(into, paths, env);
}, Effect.scoped);

/** What the last look at the files gave. */
export interface Look {
  /** Files that must not be touched. If there is one, nothing is. */
  readonly clash: readonly string[];
  /** What `seenAt` gave for each file, taken before its content was compared. */
  readonly seen: ReadonlyMap<string, string | null>;
}

/** What to write, and where. */
export interface FilesToWrite<R> {
  /** The folder of the run's data, for the note that a later start of the server finds. */
  readonly home: string;
  /** The repository whose settings decide how the new files look on the disk. */
  readonly from: Place;
  readonly tree: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly to: Place;
  readonly files: readonly Difference[];
  /** Whether this is a merge, which must be found again if nobody hears of its end. */
  readonly isMerge?: boolean;
  /** Fails when one of these small texts must not come in place of a large file. */
  readonly checkSmall: (small: readonly SmallText[]) => Effect.Effect<void, RunnerError, R>;
  /** Looks at the files once more, right before the first one is touched. */
  readonly look: Effect.Effect<Look, RunnerError, R>;
  /** Keeps old files that are newer than the look. Without it, such a file is in the way. */
  readonly keepNewer?: (newer: NewerFiles) => Effect.Effect<void, RunnerError, R>;
}

/** Files that somebody saved in the last moment, each with the folder it was moved to. */
export type NewerFiles = Effect.Success<ReturnType<typeof newerIn>>;

const nothingChanged = (cause: unknown) => {
  const why = hasCode(cause, "ENOSPC") ? " The disk is full." : "";
  return failed(`The files could not be written, so nothing was changed.${why}`, cause);
};

const tryIt = <A>(work: () => Promise<A>) =>
  Effect.tryPromise({ try: work, catch: nothingChanged });

const newerIn = (note: SwapNote) => tryIt(() => newerFiles(note));

/** Git knows only whether a file can be run. Who may read and write it stays as it was. */
const keepRights = async (oldFile: string, newFile: string) => {
  const [before, after] = [await lookAt(oldFile), await lookAt(newFile)];
  if (!before?.isFile() || !after?.isFile()) return;
  const rights = Number(before.mode) & 0o666;
  const canRun = (Number(after.mode) & 0o100) !== 0;
  await NodeFSP.chmod(newFile, canRun ? rights | ((rights & 0o444) >> 2) : rights);
};

const findNewFolders = async (top: string, paths: readonly string[]) => {
  const folders = new Set<string>();
  for (const path of paths) {
    const names = path.split("/").slice(0, -1);
    for (let depth = 1; depth <= names.length; depth += 1) {
      const folder = names.slice(0, depth).join("/");
      if (folders.has(folder)) continue;
      if (!(await lookAt(NodePath.join(top, folder)))?.isDirectory()) folders.add(folder);
    }
  }
  return [...folders];
};

/** Writes down every step. The old files that go away come first, so that they make room. */
const planSteps = async (note: SwapNote, files: readonly Difference[], { seen }: Look) => {
  const put = files.filter((file) => file.to !== null);
  const steps = files
    .filter((file) => file.to === null)
    .map(({ path }) => ({ path, old: seen.get(path) ?? null, new: null as string | null }));
  for (const { path } of put) {
    const file = NodePath.join(note.work, "new", path);
    await keepRights(NodePath.join(note.top, path), file);
    const isNew = await seenAt(file);
    if (isNew === null) throw new Error(`Git did not write this file: ${path}`);
    steps.push({ path, old: seen.get(path) ?? null, new: isNew });
  }
  const paths = put.map(({ path }) => path);
  return { ...note, steps, newFolders: await findNewFolders(note.top, paths) } satisfies SwapNote;
};

type Kind = Pick<SwapNote, "anyOld" | "merges">;
const makeWork = Effect.fnUntraced(function* (home: string, to: Place, kind: Kind) {
  const fs = yield* FileSystem.FileSystem;
  // On the same disk as the files, so that a rename is enough. Git does not show it to the person.
  const work = yield* fs.makeTempDirectory({ directory: to.top, prefix: workPrefix });
  const stays = NodePath.resolve(to.top, to.prefix);
  const nothing = { steps: [], newFolders: [], isDone: false };
  const note: SwapNote = { top: to.top, work, stays, ...kind, ...nothing };
  yield* tryIt(() => writeNote(home, note)).pipe(
    Effect.onError(() => fs.remove(work, { recursive: true }).pipe(Effect.ignore)),
  );
  yield* fs.writeFileString(NodePath.join(work, ".gitignore"), "*\n");
  yield* fs.makeDirectory(NodePath.join(work, "new"));
  return note;
}, Effect.mapError(nothingChanged));

/**
 * Writes the files and removes those that should be gone. It gives the files that were in the way,
 * and in `kept` where old files are that somebody saved while they were taken away. If one was in
 * the way, or if it fails, all is as it was before.
 */
export const writeFiles = Effect.fn("combraton.folders.writeFiles")(function* <R = never>(
  what: FilesToWrite<R>,
) {
  const { home, from, to, tree, env = {}, files, look, keepNewer, isMerge = false } = what;
  const { checkSmall } = what;
  if (files.length === 0) return { inTheWay: [], kept: null };
  const swap = Effect.gen(function* () {
    const note = yield* makeWork(home, to, {
      anyOld: keepNewer !== undefined,
      ...(isMerge ? { merges: tree } : {}),
    });
    const paths = files.filter((file) => file.to !== null).map(({ path }) => path);
    const into = NodePath.join(note.work, "new");
    yield* checkSmall(yield* checkOutInto({ from, tree, env, paths, into }));
    const found = yield* look;
    if (found.clash.length > 0) return found.clash;
    const plan = yield* tryIt(() => planSteps(note, files, found));
    yield* tryIt(() => writeNote(home, plan));
    const swapped = yield* tryIt(() => swapFiles(plan, (next) => writeNote(home, next)));
    if (swapped.inTheWay !== null) return [swapped.inTheWay];
    if (keepNewer !== undefined) yield* keepNewer(yield* newerIn(swapped.note));
    yield* tryIt(() => writeNote(home, { ...swapped.note, isDone: true }));
    return [];
  });
  const done = yield* Effect.exit(swap);
  // This undoes everything, also after an error, unless the note says that all steps are done.
  const left = yield* settleRun(home);
  if (left !== null && left.kept === null) return yield* failed(left.sentence);
  return { inTheWay: yield* done, kept: left?.kept ?? null };
}, Effect.uninterruptible);
