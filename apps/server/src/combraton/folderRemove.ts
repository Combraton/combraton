// Takes the folder of a run off the disk, for good.
// oxlint-disable effecttsgo/node-builtin-import -- plain functions walk through a folder
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";

import { hasCode, lookAt } from "./folderDisk.ts";
import { failed } from "./folderGit.ts";
import { hasNote } from "./folderNotes.ts";

/** Tools like Go's module cache make folders that nobody may write to, or remove from. */
const allowWriting = async (folder: string): Promise<void> => {
  try {
    await NodeFSP.chmod(folder, 0o700);
    for (const entry of await NodeFSP.readdir(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) await allowWriting(`${folder}/${entry.name}`);
    }
  } catch (error) {
    // The first try to remove everything may still be at work after it failed. On a Mac, a folder that
    // is just going answers EINVAL.
    if (!hasCode(error, "ENOENT", "EINVAL")) throw error;
  }
};

const cannotRemove = (cause: unknown) => failed("The folder could not be removed.", cause);

/** Removes a folder with all that is in it. One that is gone already is fine. */
export const removeFolder = Effect.fn("combraton.folders.removeFolder")(function* (folder: string) {
  const remove = () => NodeFSP.rm(folder, { recursive: true, force: true, maxRetries: 5 });
  yield* Effect.tryPromise({
    try: () =>
      remove().catch(async (error: unknown) => {
        if (!hasCode(error, "EACCES", "EPERM")) throw error;
        await allowWriting(folder);
        await remove();
      }),
    catch: cannotRemove,
  });
});

/** A note that waits for the disk of the project stays. The next start or merge finds it. */
export const removeRun = Effect.fn("combraton.folders.removeRun")(function* (
  home: string,
  top: string,
) {
  yield* removeFolder(top);
  if (!(yield* hasNote(home))) yield* removeFolder(home);
});

/**
 * Gives the files of a run another name before they are removed, and says which. So the folder of a run
 * is whole or not there: a merge of half a folder would delete the person's files.
 */
export const moveAway = Effect.fn("combraton.folders.moveAway")(function* (
  home: string,
  top: string,
) {
  const away = NodePath.join(home, "removed");
  const move = async () => {
    const isMoved = (await lookAt(away)) !== null;
    if (isMoved || (await lookAt(top)) === null) return isMoved;
    await NodeFSP.rename(top, away);
    return false;
  };
  // An earlier try can have moved it. What is at the old place since then is no work of the run.
  if (yield* Effect.tryPromise({ try: move, catch: cannotRemove })) yield* removeFolder(top);
  return away;
});
