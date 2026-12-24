// oxlint-disable effecttsgo/node-builtin-import -- it must see a link itself, and Effect's stat follows it
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import * as Schema from "effect/Schema";

/** The new files that go into a folder, and the old ones that leave it. */
export interface Swap {
  readonly top: string;
  /** A folder on the same disk. The new files wait in `new`, and the old ones go to `old`. */
  readonly work: string;
  readonly put: readonly string[];
  readonly remove: readonly string[];
  /** This folder stays, also when no file is left in it. */
  readonly stays: string;
}

/** The swap failed and could not be undone completely. The old files are still in `work`. */
export class NotUndone extends Schema.TaggedError<NotUndone>()("NotUndone", {
  work: Schema.String,
  cause: Schema.Defect(),
}) {}

/** What is at a path, without following a link. `null` when nothing is there. */
export const lookAt = (path: string) =>
  NodeFSP.lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  });

type Undo = () => Promise<unknown>;

const move = async (from: string, to: string, undo: Undo[]) => {
  await NodeFSP.rename(from, to);
  undo.push(() => NodeFSP.rename(to, from));
};

const makeFolder = async (folder: string, undo: Undo[]): Promise<void> => {
  if ((await lookAt(folder)) !== null) return;
  await makeFolder(NodePath.dirname(folder), undo);
  await NodeFSP.mkdir(folder);
  undo.push(() => NodeFSP.rmdir(folder));
};

/** Removes a folder that holds only empty folders. It fails when there is a file left. */
const removeEmptyFolder = async (folder: string, undo: Undo[]): Promise<void> => {
  for (const name of await NodeFSP.readdir(folder)) {
    await removeEmptyFolder(NodePath.join(folder, name), undo);
  }
  await NodeFSP.rmdir(folder);
  undo.push(() => NodeFSP.mkdir(folder));
};

/** Git knows only whether a file can be run. Who may read and write it stays as it was. */
const keepRights = async (oldFile: string, newFile: string) => {
  const [before, after] = [await lookAt(oldFile), await lookAt(newFile)];
  if (!before?.isFile() || !after?.isFile()) return;
  const canRun = (after.mode & 0o100) !== 0;
  const rights = before.mode & 0o666;
  await NodeFSP.chmod(newFile, canRun ? rights | ((rights & 0o444) >> 2) : rights);
};

const swapAll = async ({ top, work, put, remove }: Swap, undo: Undo[]) => {
  const [newFiles, oldFiles] = [NodePath.join(work, "new"), NodePath.join(work, "old")];
  for (const path of put) await keepRights(NodePath.join(top, path), NodePath.join(newFiles, path));
  for (const path of [...remove, ...put]) {
    const file = NodePath.join(top, path);
    const found = await lookAt(file);
    if (found === null || found.isDirectory()) continue;
    const old = NodePath.join(oldFiles, path);
    await NodeFSP.mkdir(NodePath.dirname(old), { recursive: true });
    await move(file, old, undo);
  }
  for (const path of put) {
    const file = NodePath.join(top, path);
    if ((await lookAt(file)) !== null) await removeEmptyFolder(file, undo);
    await makeFolder(NodePath.dirname(file), undo);
    await move(NodePath.join(newFiles, path), file, undo);
  }
};

const tidyFolders = async ({ top, stays, remove }: Swap) => {
  for (const path of remove) {
    let folder = NodePath.dirname(NodePath.join(top, path));
    while (folder !== top && !`${stays}/`.startsWith(`${folder}/`)) {
      const isGone = await NodeFSP.rmdir(folder).then(
        () => true,
        (error: NodeJS.ErrnoException) => error.code === "ENOENT",
      );
      if (!isGone) break;
      folder = NodePath.dirname(folder);
    }
  }
};

/**
 * Puts all new files into a folder and takes the old ones out, or changes nothing. It only renames,
 * so a full disk cannot stop it halfway. When something else does, every step is undone.
 */
export const swapFiles = async (swap: Swap) => {
  const undo: Undo[] = [];
  try {
    await swapAll(swap, undo);
  } catch (error) {
    try {
      for (const step of undo.toReversed()) await step();
    } catch (cause) {
      throw new NotUndone({ work: swap.work, cause });
    }
    throw error;
  }
  await tidyFolders(swap);
};
