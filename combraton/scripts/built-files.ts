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
const NOT_TEXT = /\.(map|zst|png|jpg|gif|webp|ico|woff2?|ttf|pfb|bcmap|wasm|node|mp3|glb)$/;

/** Reads every built file under `folder` that can hold words. No folder means no files. */
export async function readBuiltFiles(folder: string): Promise<BuiltFile[]> {
  const entries = await NodeFSP.readdir(folder, { recursive: true, withFileTypes: true }).catch(
    () => [],
  );
  const files = entries.filter((entry) => entry.isFile() && !NOT_TEXT.test(entry.name));
  return Promise.all(
    files.map(async (entry) => {
      const path = NodePath.join(entry.parentPath, entry.name);
      return { path: NodePath.relative(folder, path), text: await NodeFSP.readFile(path, "utf8") };
    }),
  );
}
