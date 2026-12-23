// Fails when the built app still says T3 Code anywhere but in the credit line, names T3 Code's
// data folder, builds a link into its desktop app, or holds anything the rename would still change.
// Run it after `pnpm exec vp run --filter t3 build`.
import { CREDIT } from "../brand/credit.ts";
import { renameProduct } from "../brand/name.ts";
import { BUILT_APP, type BuiltFile, readBuiltFiles } from "./built-files.ts";

// The name, T3 Code's data folder as a person writes it, and the link that opens its desktop app.
const OLD_NAME = /T3[ -]Code|~[/\\]+\.t3\b|:\/\/auth\/codex\b/g;
const WORDS_AROUND = 30;

/** The first place in every line of `text` where the rename would still change something. */
function missedByRename(path: string, text: string): string[] {
  const renamed = renameProduct(text);
  if (renamed === text) return [];
  const after = renamed.split("\n");
  return text.split("\n").flatMap((line, index) => {
    if (line === after[index]) return [];
    let start = 0;
    while (line[start] === after[index]?.[start]) start++;
    const words = line.slice(Math.max(0, start - WORDS_AROUND), start + WORDS_AROUND);
    return [`${path}:${index + 1}: the rename would change: ${words}`];
  });
}

/** Every place in `files` that still has T3's name, in plain words. Empty means the build is clean. */
export function findNameProblems(files: ReadonlyArray<BuiltFile>): string[] {
  if (files.length === 0) {
    return ["There is nothing to check. Build first: pnpm exec vp run --filter t3 build"];
  }
  const problems = files.flatMap(({ path, text }) => {
    const rest = text.replaceAll(CREDIT, "");
    const named = Array.from(rest.matchAll(OLD_NAME), (match) => {
      const start = Math.max(0, match.index - WORDS_AROUND);
      return `${path}: ${rest.slice(start, match.index + match[0].length + WORDS_AROUND)}`;
    });
    // A line that still has the full name is already listed.
    return named.length > 0 ? named : missedByRename(path, rest);
  });
  if (!files.some(({ text }) => text.includes(CREDIT))) {
    problems.push("The credit line is in no built file. The About page must show it.");
  }
  return problems;
}

if (import.meta.main) {
  const problems = findNameProblems(await readBuiltFiles(BUILT_APP));
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  process.stderr.write(`check-name: ${problems.length} problem(s)\n`);
  process.exitCode = problems.length === 0 ? 0 : 1;
}
