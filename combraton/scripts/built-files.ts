// oxlint-disable effecttsgo/node-builtin-import -- A plain script helper that reads files.
// What the checks of a built app read.
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

/** A built file: where it is and what it says. */
export interface BuiltFile {
  readonly path: string;
  readonly text: string;
}

/** Where `vp run --filter combraton build` puts the server and the web app. */
export const BUILT_APP = NodePath.join(import.meta.dirname, "../../apps/server/dist");

// Source maps hold T3's own source, `.zst` files are compressed fonts, and the rest hold no words.
const NOT_TEXT = /\.(map|zst|png|jpg|gif|webp|ico|icns|woff2?|ttf|pfb|bcmap|wasm|node|mp3|glb)$/;

/** One entry of an Electron archive's list: a folder, or a file and where its bytes are. */
interface ArchiveEntry {
  readonly files?: Readonly<Record<string, ArchiveEntry>>;
  readonly offset?: string;
  readonly size?: number;
}

/**
 * The files packed into an Electron archive (`app.asar`) that can hold words. It is a list of names
 * as JSON, then the files' bytes one after another. Files kept beside it are read from their folder.
 */
export function readArchiveFiles(archive: Buffer, path: string): BuiltFile[] {
  // Four numbers come first: the second says how long the list's part is, the fourth the JSON.
  const start = 8 + archive.readUInt32LE(4);
  const list: ArchiveEntry = JSON.parse(
    archive.toString("utf8", 16, 16 + archive.readUInt32LE(12)),
  );
  const read = (entry: ArchiveEntry, at: string): BuiltFile[] => {
    if (entry.files) {
      const inside = Object.entries(entry.files);
      return inside.flatMap(([name, child]) => read(child, `${at}/${name}`));
    }
    // A link has no bytes, and a file kept beside the archive has no offset.
    if (entry.offset === undefined || NOT_TEXT.test(at)) return [];
    const from = start + Number(entry.offset);
    return [{ path: at, text: archive.toString("utf8", from, from + (entry.size ?? 0)) }];
  };
  return read(list, path);
}

/** Reads every built file under `folder` that can hold words. No folder means no files. */
export async function readBuiltFiles(folder: string): Promise<BuiltFile[]> {
  const entries = await NodeFSP.readdir(folder, { recursive: true, withFileTypes: true }).catch(
    () => [],
  );
  const files = entries.filter((entry) => entry.isFile() && !NOT_TEXT.test(entry.name));
  const read = await Promise.all(
    files.map(async (entry) => {
      const path = NodePath.join(entry.parentPath, entry.name);
      const name = NodePath.relative(folder, path);
      if (entry.name.endsWith(".asar")) {
        return readArchiveFiles(await NodeFSP.readFile(path), name);
      }
      return [{ path: name, text: await NodeFSP.readFile(path, "utf8") }];
    }),
  );
  return read.flat();
}
