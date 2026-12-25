// Looks at files on the disk and moves them, without ever writing over one.
// oxlint-disable effecttsgo/node-builtin-import -- it must see a link itself, and Effect's stat follows it
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeTimersPromises from "node:timers/promises";

/** Whether Node's error says one of these. */
export const hasCode = (error: unknown, ...codes: readonly string[]) =>
  error instanceof Error && "code" in error && codes.includes(`${error.code}`);

/** Tries again for five seconds on Windows, which refuses it while another program has the file open. */
const whenFree = async (change: () => Promise<void>) => {
  for (let wait = 10; ; wait *= 2) {
    try {
      return await change();
    } catch (error) {
      const isInUse = NodePath.sep === "\\" && hasCode(error, "EPERM", "EACCES", "EBUSY");
      if (!isInUse || wait > 2560) throw error;
      await NodeTimersPromises.setTimeout(wait);
    }
  }
};

/** Renames, on Windows as soon as no other program has one of the two files open for itself. */
export const rename = (from: string, to: string) => whenFree(() => NodeFSP.rename(from, to));

/** Writes a file that is on the disk after this, completely or not at all, also in a power cut. */
export const writeWhole = async (path: string, text: string) => {
  const next = `${path}.new`;
  const file = await NodeFSP.open(next, "w");
  try {
    await file.writeFile(text);
    await file.sync();
  } finally {
    await file.close();
  }
  await rename(next, path);
};

/** What is at a path, without following a link. `null` when nothing is there. */
export const lookAt = (path: string) =>
  NodeFSP.lstat(path, { bigint: true }).catch((error: unknown) => {
    if (hasCode(error, "ENOENT", "ENOTDIR")) return null;
    throw error;
  });

/** Says what is at a path in words that are different after every change of the file. */
export const seenAt = async (path: string) => {
  const found = await lookAt(path);
  if (found === null) return null;
  if (found.isDirectory()) return "folder";
  if (found.isSymbolicLink()) return `link to ${await NodeFSP.readlink(path)}`;
  return `file ${found.ino} ${found.size} ${found.mtimeNs} ${found.mode}`;
};

/** Whether there is anything but folders below a folder. */
export const holdsFile = async (folder: string): Promise<boolean> => {
  for (const entry of await NodeFSP.readdir(folder, { withFileTypes: true })) {
    if (!entry.isDirectory()) return true;
    if (await holdsFile(NodePath.join(folder, entry.name))) return true;
  }
  return false;
};

/** Whether the way to a file leads through real folders only. A link could lead out of the project. */
export const hasRealFolders = async (top: string, path: string) => {
  let folder = top;
  for (const name of path.split("/").slice(0, -1)) {
    folder = NodePath.join(folder, name);
    const found = await lookAt(folder);
    if (found === null) return true;
    if (!found.isDirectory()) return false;
  }
  return true;
};

/** Whether two files have the same bytes. */
const isCopyOf = async (one: string, other: string) =>
  (await NodeFSP.readFile(one)).equals(await NodeFSP.readFile(other));

/** Whether two files have the same bytes, apart from the ends of their lines. */
export const hasSameLines = async (one: string, other: string) => {
  if (await isCopyOf(one, other)) return true;
  // In `latin1` every byte is one character.
  const read = async (path: string) => (await NodeFSP.readFile(path)).toString("latin1");
  const plain = (text: string) => text.replaceAll("\r\n", "\n");
  return plain(await read(one)) === plain(await read(other));
};

/**
 * Moves a file to a path where nothing is, and says what `seenAt` gives there now. It gives `null`,
 * and moves nothing, when something is there by now. A plain rename would write over it.
 */
export const moveToFreePath = async (from: string, to: string) => {
  const found = await lookAt(from);
  let seen = await seenAt(from);
  try {
    if (found?.isSymbolicLink()) await NodeFSP.symlink(await NodeFSP.readlink(from), to);
    else await NodeFSP.link(from, to);
  } catch (error) {
    if (hasCode(error, "EEXIST")) return null;
    // Some disks know no second name for a file.
    if (!hasCode(error, "ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EPERM", "EMLINK")) throw error;
    try {
      await NodeFSP.copyFile(from, to, NodeFSP.constants.COPYFILE_EXCL);
    } catch (cause) {
      if (hasCode(cause, "EEXIST")) return null;
      throw cause;
    }
    // A copy looks different. It is only called ours when nobody has saved over it yet.
    const copy = await seenAt(to);
    if (await isCopyOf(from, to)) seen = copy;
  }
  await whenFree(() => NodeFSP.unlink(from));
  return seen;
};
