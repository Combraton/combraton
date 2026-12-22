// oxlint-disable effecttsgo/node-builtin-import -- A plain script that reads the built files.
// Fails when the built app still says T3 Code anywhere but in the credit line. Run it after
// `pnpm exec vp run --filter t3 build`.
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import { CREDIT } from "../brand/credit.ts";

/** A built file: where it is and what it says. */
export interface BuiltFile {
  readonly path: string;
  readonly text: string;
}

const OLD_NAME = /T3[ -]Code/g;
const WORDS_AROUND = 30;

/** Every place in `files` that still has T3's name, in plain words. Empty means the build is clean. */
export function findNameProblems(files: ReadonlyArray<BuiltFile>): string[] {
  if (files.length === 0) {
    return ["There is nothing to check. Build first: pnpm exec vp run --filter t3 build"];
  }
  const problems = files.flatMap(({ path, text }) => {
    const rest = text.replaceAll(CREDIT, "");
    return Array.from(rest.matchAll(OLD_NAME), (match) => {
      const start = Math.max(0, match.index - WORDS_AROUND);
      return `${path}: ${rest.slice(start, match.index + match[0].length + WORDS_AROUND)}`;
    });
  });
  if (!files.some(({ text }) => text.includes(CREDIT))) {
    problems.push("The credit line is in no built file. The About page must show it.");
  }
  return problems;
}

// Source maps hold T3's own source, `.zst` files are compressed fonts, and the rest hold no words.
const NOT_TEXT = /\.(map|zst|png|jpg|gif|webp|ico|woff2?|ttf|pfb|bcmap|wasm|node|mp3|glb)$/;

/** Reads every built file under `folder` that can hold words. */
async function readBuiltFiles(folder: string): Promise<BuiltFile[]> {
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

if (import.meta.main) {
  const built = NodePath.join(import.meta.dirname, "../../apps/server/dist");
  const problems = findNameProblems(await readBuiltFiles(built));
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  process.stderr.write(`check-name: ${problems.length} problem(s)\n`);
  process.exitCode = problems.length === 0 ? 0 : 1;
}
