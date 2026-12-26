// Says for each file that is about to change what is there now, and whether it may be touched.
// oxlint-disable effecttsgo/node-builtin-import -- used by plain functions beside `lookAt`
import * as NodeFSP from "node:fs/promises";

import * as Effect from "effect/Effect";

import type { Difference } from "./folderDifference.ts";
import { lookAt, seenAt } from "./folderDisk.ts";
import { failed } from "./folderGit.ts";

/** What is in the way of a file. "blocked" is anything that must not be touched. */
export interface OnDisk {
  readonly kind: "nothing" | "file" | "blocked";
  /** What `seenAt` gave, or `null` when the path will be free by the time its turn comes. */
  readonly seen: string | null;
}

const nothing: OnDisk = { kind: "nothing", seen: null };
const blocked: OnDisk = { kind: "blocked", seen: null };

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
    if (found === null) return nothing;
    // A link could lead out of the folder. A file is fine only when it is taken away before.
    if (!found.isDirectory()) return removed.has(parent) ? nothing : blocked;
  }
  const found = await lookAt(`${top}/${path}`);
  if (found === null) return nothing;
  const seen = await seenAt(`${top}/${path}`);
  if (found.isDirectory()) {
    const isFree = to !== null && (await holdsOnly(top, path, removed));
    return isFree ? { kind: "nothing", seen } : blocked;
  }
  if (!found.isFile() && !found.isSymbolicLink()) return blocked;
  // On a disk that does not tell `Read.md` from `read.md`, the new name shows the old file.
  const isOldName = from === null && found.nlink === 1n && removedFiles.has(`${found.ino}`);
  return isOldName ? nothing : { kind: "file", seen };
};

const lookAtAll = async (top: string, files: readonly Difference[]) => {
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

/** Looks at the paths of some files in a folder, before anything there changes. */
export const lookAtDisk = Effect.fn("combraton.folders.lookAtDisk")(
  (top: string, files: readonly Difference[]) =>
    Effect.tryPromise({
      try: () => lookAtAll(top, files),
      catch: (cause) => failed("The files of this folder could not be read.", cause),
    }),
);

/** Only what `seenAt` gave, by path. */
export const seenOf = (onDisk: ReadonlyMap<string, OnDisk>) =>
  new Map([...onDisk].map(([path, { seen }]) => [path, seen]));
