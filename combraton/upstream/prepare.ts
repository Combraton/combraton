// oxlint-disable effecttsgo/node-builtin-import -- a plain script
// Prints the tree of a commit without the folders we leave out and with our name.
// Usage: node combraton/upstream/prepare.ts <commit>
import * as NodePath from "node:path";

import { formatRenamed } from "./format.ts";
import { isLeftOut, renamePath, renameText } from "./rename.ts";
import { contextsIn, movedKeys, moveKeys } from "./translations.ts";
import { readTree, type TreeFile, writeTree } from "./tree.ts";

const ENGLISH = "/translations/en.json";

/** The keys that move in each folder of translations, by folder. */
function movedByFolder(files: ReadonlyArray<TreeFile>) {
  const code = files.filter(({ path }) => /\.tsx?$/.test(path) && !path.includes(".test."));
  const contexts = [...new Set(code.flatMap(({ text = "" }) => contextsIn(text)))];
  return new Map(
    files.flatMap(({ path, text }) => {
      if (!path.endsWith(ENGLISH) || text === undefined) return [];
      const rename = (part: string) => renameText(path, part);
      return [[NodePath.dirname(path), movedKeys(text, contexts, rename)] as const];
    }),
  );
}

/** Two files must never become one: the second would silently replace the first. */
function refuseSamePath(before: ReadonlyArray<TreeFile>, after: ReadonlyArray<TreeFile>) {
  const taken = new Map<string, string>();
  after.forEach(({ path }, index) => {
    const from = before[index]?.path ?? path;
    const other = taken.get(path);
    if (other !== undefined) throw new Error(`${other} and ${from} would both become ${path}`);
    taken.set(path, from);
  });
}

/** T3's files as we want them: without the folders we leave out, and with our name. */
export function prepareFiles(files: ReadonlyArray<TreeFile>) {
  const carried = files.filter(({ path }) => !isLeftOut(path));
  const moved = movedByFolder(carried);
  const renamed = carried.map((file) => {
    const path = renamePath(file.path);
    if (file.text === undefined) return { ...file, path, changed: false };
    const keys = file.path.endsWith(".json") ? moved.get(NodePath.dirname(file.path)) : undefined;
    const text = renameText(file.path, keys ? moveKeys(file.text, keys) : file.text);
    return { ...file, path, text, changed: text !== file.text };
  });
  refuseSamePath(carried, renamed);
  return renamed;
}

/** The same files, with the changed ones formatted as T3 formats its code. */
function formatFiles(before: ReadonlyArray<TreeFile>, files: ReturnType<typeof prepareFiles>) {
  const textBefore = new Map(before.map(({ path, text = "" }) => [renamePath(path), text]));
  const changed = files.filter((file) => file.changed);
  const texts = formatRenamed(
    changed.map(({ path, text = "" }) => ({
      path,
      before: textBefore.get(path) ?? "",
      after: text,
    })),
  );
  const formatted = new Map(changed.map(({ path }, index) => [path, texts[index]]));
  return files.map((file) => ({ ...file, ...textIfAny(formatted.get(file.path)) }));
}

const textIfAny = (text: string | undefined) => (text === undefined ? {} : { text });

/** Stores the prepared tree of `commit` in git and returns its id. */
export function prepareTree(root: string, commit: string): string {
  const files = readTree(root, commit);
  return writeTree(root, formatFiles(files, prepareFiles(files)));
}

if (import.meta.main) {
  const commit = process.argv[2];
  if (!commit) throw new Error("Usage: node combraton/upstream/prepare.ts <commit>");
  process.stdout.write(`${prepareTree(process.cwd(), commit)}\n`);
}
