// oxlint-disable effecttsgo/node-builtin-import -- a plain script
// Prints the tree of a commit without the folders we leave out and with our name.
// Usage: node combraton/upstream/prepare.ts <commit>
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { formatRenamed } from "./format.ts";
import { renamePath, renameText } from "./rename.ts";
import { leftOutBy, readSeams, SEAMS_FILE } from "./seams.ts";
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

/** The files with our name in their paths, texts and translations. */
export function renameFiles(carried: ReadonlyArray<TreeFile>) {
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
function formatFiles(before: ReadonlyArray<TreeFile>, files: ReturnType<typeof renameFiles>) {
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

/** What preparing a commit gives. */
interface Prepared {
  /** The id of the new tree in git. */
  readonly tree: string;
  /** Rows under "Left out" in SEAMS.md that name no file of the commit. */
  readonly unused: ReadonlyArray<string>;
}

/** Stores the prepared tree of `commit` in git. What we leave out is read from our own SEAMS.md. */
export function prepareTree(root: string, commit: string): Prepared {
  const seams = readSeams(NodeFS.readFileSync(NodePath.join(root, SEAMS_FILE), "utf8"));
  const rowFor = leftOutBy(seams);
  const files = readTree(root, commit).map((file) => ({ file, row: rowFor(file.path) }));
  const used = new Set(files.map(({ row }) => row));
  const carried = files.filter(({ row }) => row === undefined).map(({ file }) => file);
  return {
    tree: writeTree(root, formatFiles(carried, renameFiles(carried))),
    unused: seams.leftOut.map(({ path }) => path).filter((path) => !used.has(path)),
  };
}

if (import.meta.main) {
  const commit = process.argv[2];
  if (!commit) throw new Error("Usage: node combraton/upstream/prepare.ts <commit>");
  process.stdout.write(`${prepareTree(process.cwd(), commit).tree}\n`);
}
