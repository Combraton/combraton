// Finds T3's name in our files. The rules that rename a T3 release say what counts as the name,
// and their list of exceptions says where it may stay.
// oxlint-disable effecttsgo/node-builtin-import -- a small script that reads files
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { renamePath, renameText } from "../upstream/rename.ts";
import { textOf } from "../upstream/tree.ts";
import { type Check, listFiles, runChecks } from "./repository.ts";

function problemsIn(path: string, text: string): string[] {
  if (renameText(path, text) === text) return [];
  const lines = text.split("\n").flatMap((line, index) => {
    const ours = renameText(path, line);
    return ours === line
      ? []
      : [`${path}:${index + 1}: has T3's name: ${line.trim().slice(0, 100)}`];
  });
  return lines.length > 0 ? lines : [`${path}: has T3's name, split by a line break.`];
}

/** Every file, path and package of the repository at `root` that has T3's name but no exception. */
export function checkName(root: string): string[] {
  return listFiles(root, ".").flatMap((path) => {
    const ours = renamePath(path);
    const named = ours === path ? [] : [`${path}: the path has T3's name. Call it ${ours}.`];
    const file = NodePath.join(root, path);
    const { text } = NodeFS.statSync(file).isFile() ? textOf(NodeFS.readFileSync(file)) : {};
    return text === undefined ? named : [...named, ...problemsIn(path, text)];
  });
}

/** The check of the name, as `pnpm combraton:check` runs it. */
export const nameCheck: Check = {
  name: "name",
  rule: "no file, path or package has T3's name, apart from the exceptions in combraton/upstream/rules.ts",
  find: checkName,
};

if (import.meta.main) runChecks([nameCheck]);
