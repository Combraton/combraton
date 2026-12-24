// Puts new files into a folder and takes old ones out, one after the other, so that every step can
// be undone: also later, by another process, from the note alone.
// oxlint-disable effecttsgo/node-builtin-import -- plain functions that work with links themselves
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import * as Schema from "effect/Schema";

import { hasRealFolders, holdsFile, lookAt, moveToFreePath, seenAt } from "./folderDisk.ts";

/** One path that changes. `old` is what the last check saw there, and `new` the file that comes. */
const SwapStep = Schema.Struct({
  path: Schema.String,
  old: Schema.NullOr(Schema.String),
  new: Schema.NullOr(Schema.String),
});

/** All that is needed to undo or finish a swap. It is on the disk before the first change. */
export const SwapNote = Schema.Struct({
  /** The folder whose files change. */
  top: Schema.String,
  /** A folder in `top`. The new files wait in `new`, and the old ones go to `old`. */
  work: Schema.String,
  /** This folder stays, also when no file is left in it. */
  stays: Schema.String,
  steps: Schema.Array(SwapStep),
  /** The folders that are not there yet, each after the one it is in. */
  newFolders: Schema.Array(Schema.String),
  /** Old files may be others than the last check saw, because a point keeps what they are. */
  anyOld: Schema.Boolean,
  isDone: Schema.Boolean,
  /** The name of the files that a merge brings over. Missing when files go back into a run. */
  merges: Schema.optionalKey(Schema.String),
});
export type SwapNote = typeof SwapNote.Type;
type SwapStep = typeof SwapStep.Type;

/** What stayed in `old`. `canRetry` says that the disk refused, so a later try may work. */
export interface LeftFiles {
  readonly paths: readonly string[];
  readonly canRetry: boolean;
}

// Each step has a folder of its own there, because a disk may take `a.txt` and `A.txt` for the same.
const oldPath = ({ work }: SwapNote, at: number, path: string) =>
  NodePath.join(work, "old", `${at}`, path);

/** Whether what was moved away may go: it is still what the last check saw, or a point keeps it. */
const mayGo = async (note: SwapNote, at: number, step: SwapStep) => {
  const moved = oldPath(note, at, step.path);
  const found = await seenAt(moved);
  if (found === "folder" && (await holdsFile(moved))) return false;
  return note.anyOld || found === step.old;
};

/** The old files that somebody saved since the last check, each with the folder it is in now. */
export const newerFiles = async (note: SwapNote) => {
  const newer: { readonly path: string; readonly folder: string }[] = [];
  for (const [at, step] of note.steps.entries()) {
    const found = await seenAt(oldPath(note, at, step.path));
    if (found === null || found === "folder" || found === step.old) continue;
    newer.push({ path: step.path, folder: oldPath(note, at, "") });
  }
  return newer;
};

/** Does one step and says what is there now. `false`: the person changed something there. */
const doStep = async (note: SwapNote, at: number, step: SwapStep) => {
  const file = NodePath.join(note.top, step.path);
  const old = oldPath(note, at, step.path);
  if (!(await hasRealFolders(note.top, step.path))) return false;
  if ((await lookAt(file)) !== null) {
    await NodeFSP.mkdir(NodePath.dirname(old), { recursive: true });
    await NodeFSP.rename(file, old);
  }
  // Only now nobody can save over it any more, so only now the comparison counts.
  if (!(await mayGo(note, at, step))) return false;
  if (step.new === null) return null;
  await NodeFSP.mkdir(NodePath.dirname(file), { recursive: true });
  const next = NodePath.join(note.work, "new", step.path);
  if (!note.anyOld) return (await moveToFreePath(next, file)) ?? false;
  // A program that writes without a pause would always be faster than we are.
  await NodeFSP.rename(next, file);
  return step.new;
};

/**
 * Does all steps, and stops at the first that cannot be done. It gives the path where the person
 * changed something, or `null`, and the note as it is then. It undoes nothing and ends nothing.
 */
export const swapFiles = async (note: SwapNote, write: (note: SwapNote) => Promise<void>) => {
  const steps = [...note.steps];
  for (const [at, step] of note.steps.entries()) {
    const isNow = await doStep(note, at, step);
    if (isNow === false) return { inTheWay: step.path, note };
    // Where the file had to be copied it looks different, and the undo must know it as ours.
    if (isNow !== step.new) {
      steps[at] = { ...step, new: isNow };
      await write({ ...note, steps });
    }
  }
  return { inTheWay: null, note: { ...note, steps } };
};

/** Takes our own new file away again. A file that the person saved there meanwhile stays. */
const takeBack = async (note: SwapNote, at: number, step: SwapStep) => {
  const file = NodePath.join(note.top, step.path);
  if (step.new === null || (await seenAt(file)) !== step.new) return;
  // Somebody removed the old file from the work folder. Then ours is the only one left.
  if (step.old !== null && (await lookAt(oldPath(note, at, step.path))) === null) return;
  const aside = NodePath.join(note.work, "undone", `${at}`);
  await NodeFSP.mkdir(NodePath.dirname(aside), { recursive: true });
  await NodeFSP.rename(file, aside);
  if ((await seenAt(aside)) !== step.new) await moveToFreePath(aside, file);
};

const removeNewFolders = async ({ top, newFolders }: SwapNote, path: string) => {
  const folders = new Set(newFolders);
  let folder = NodePath.posix.dirname(path);
  while (folders.has(folder)) {
    const isGone = await NodeFSP.rmdir(NodePath.join(top, folder)).then(
      () => true,
      () => false,
    );
    if (!isGone) return;
    folder = NodePath.posix.dirname(folder);
  }
};

/** Undoes one step, whether it was done, half done or never begun. `false`: the old file stayed. */
const undoStep = async (note: SwapNote, at: number, step: SwapStep) => {
  const file = NodePath.join(note.top, step.path);
  const old = oldPath(note, at, step.path);
  await takeBack(note, at, step);
  if (step.new !== null) await removeNewFolders(note, step.path);
  const kept = await seenAt(old);
  if (kept === null) return true;
  const isFree = (await lookAt(file)) === null;
  if (kept === "folder") {
    if (isFree) await NodeFSP.rename(old, file);
    return isFree || !(await holdsFile(old));
  }
  if (!isFree) {
    // An undo that was cut off between two steps left both names of the same file.
    if ((await seenAt(file)) !== kept) return false;
    await NodeFSP.unlink(old);
    return true;
  }
  if (!(await hasRealFolders(note.top, step.path))) return false;
  await NodeFSP.mkdir(NodePath.dirname(file), { recursive: true });
  return (await moveToFreePath(old, file)) !== null;
};

/** Puts all old files back, the last one first. One that cannot go back does not stop the others. */
export const undoSwap = async (note: SwapNote): Promise<LeftFiles> => {
  const paths: string[] = [];
  let canRetry = false;
  for (const [at, step] of [...note.steps.entries()].toReversed()) {
    try {
      if (!(await undoStep(note, at, step))) paths.push(step.path);
    } catch {
      paths.push(step.path);
      canRetry = true;
    }
  }
  return { paths, canRetry };
};

const removeEmptyFolders = async ({ top, stays, steps }: SwapNote) => {
  for (const step of steps) {
    let folder = NodePath.dirname(NodePath.join(top, step.path));
    while (step.new === null && folder !== top && !`${stays}/`.startsWith(`${folder}/`)) {
      const isGone = await NodeFSP.rmdir(folder).then(
        () => true,
        () => false,
      );
      if (!isGone && (await lookAt(folder)) !== null) break;
      folder = NodePath.dirname(folder);
    }
  }
};

/** Clears up after all steps. It names the old files that an open editor still wrote into. */
export const finishSwap = async (note: SwapNote): Promise<LeftFiles> => {
  await removeEmptyFolders(note);
  const paths: string[] = [];
  for (const [at, step] of note.steps.entries()) {
    const old = oldPath(note, at, step.path);
    if ((await lookAt(old)) !== null && !(await mayGo(note, at, step))) paths.push(step.path);
  }
  return { paths, canRetry: false };
};
