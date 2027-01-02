// oxlint-disable effecttsgo/node-builtin-import -- A plain script with no Effect runtime.
// Keeps the folders of the person who builds a release out of the files that everybody downloads.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

/**
 * The folders that give away who built an app: each home folder, and the checkout. For a checkout on
 * another drive it is the whole drive, since its name can be the person's.
 */
export function buildersFolders(root: string, homes: ReadonlyArray<string>): string[] {
  const drive = /^\/Volumes\/[^/]+/.exec(root)?.[0];
  return [...new Set([...homes, drive ?? root])];
}

/**
 * The flags with which Rust writes short made up folders into a program, and not the real ones.
 * In the form of `CARGO_ENCODED_RUSTFLAGS`, because a folder can have a space in its name.
 */
export function rustFlagsWithout(folders: ReadonlyArray<string>): string {
  return folders.map((folder) => `--remap-path-prefix=${folder}=/build`).join("\u001f");
}

/** A text as the files of an app can hold it: with one byte for a usual sign, or with two in either order. */
function bytesOf(text: string): Buffer[] {
  const two = Buffer.from(text, "utf16le");
  return [Buffer.from(text), two, Buffer.from(two).swap16()];
}

/**
 * The files below `folder` that hold one of `names`, as it is or as it stands in a web address, and the
 * links that lead to one. It does not look into compressed files.
 */
export function filesThatName(folder: string, names: ReadonlyArray<string>): string[] {
  const searched = names.flatMap((name) => [...bytesOf(name), ...bytesOf(encodeURI(name))]);
  return NodeFS.readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() || entry.isSymbolicLink())
    .filter((entry) => {
      const place = NodePath.join(entry.parentPath, entry.name);
      const content = entry.isFile()
        ? NodeFS.readFileSync(place)
        : Buffer.from(NodeFS.readlinkSync(place));
      return searched.some((name) => content.includes(name));
    })
    .map((entry) => NodePath.relative(folder, NodePath.join(entry.parentPath, entry.name)));
}
