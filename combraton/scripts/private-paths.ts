// oxlint-disable effecttsgo/node-builtin-import -- A plain script with no Effect runtime.
// Keeps the folders of the person who builds a release out of the files that everybody downloads.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

/**
 * The folders that give away who built an app: their home, and the checkout. For a checkout on
 * another drive it is the whole drive, since its name can be the person's.
 */
export function buildersFolders(root: string, home: string): string[] {
  const drive = /^\/Volumes\/[^/]+/.exec(root)?.[0];
  return [home, drive ?? root];
}

/**
 * The flags with which Rust writes short made up folders into a program, and not the real ones.
 * In the form of `CARGO_ENCODED_RUSTFLAGS`, because a folder can have a space in its name.
 */
export function rustFlagsWithout(folders: ReadonlyArray<string>): string {
  return folders.map((folder) => `--remap-path-prefix=${folder}=/build`).join("\u001f");
}

/** The files below `folder` that hold one of `names`, as it is or as it stands in a web address. */
export function filesThatName(folder: string, names: ReadonlyArray<string>): string[] {
  const searched = names.flatMap((name) => [Buffer.from(name), Buffer.from(encodeURI(name))]);
  return NodeFS.readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => NodePath.join(entry.parentPath, entry.name))
    .filter((file) => {
      const content = NodeFS.readFileSync(file);
      return searched.some((name) => content.includes(name));
    })
    .map((file) => NodePath.relative(folder, file));
}
