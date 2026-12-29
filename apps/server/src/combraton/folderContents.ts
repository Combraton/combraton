// What git keeps under the name of a content, for the files that a run changed.
import { lfsSumIn, LONGEST_LFS_TEXT } from "@combraton/drawing";
import * as Effect from "effect/Effect";

import type { KeptFile } from "./folderDifference.ts";
import { git, type GitCall, type Place } from "./folderGit.ts";

/** Where to read, and what git needs for it. */
interface Readable {
  readonly run: Place;
  readonly env: NodeJS.ProcessEnv;
}

/** Whether git keeps a file as it is, and not where a link leads or a repository in a folder. */
export const isPlain = (file: KeptFile) => file.mode.startsWith("100");

const bytesOf = Effect.fnUntraced(function* (
  { run, env }: Readable,
  call: Pick<GitCall, "args" | "stdin" | "trouble">,
) {
  const parts: Uint8Array[] = [];
  yield* git({ cwd: run.top, env, ...call, onBytes: (part) => void parts.push(part) });
  return Buffer.concat(parts);
});

/** One content, as it is. */
export const contentOf = (from: Readable, name: string, trouble: string) =>
  bytesOf(from, { args: ["cat-file", "blob", name], trouble });

/** The size of each content, or `null` for one that is not here. */
export const sizesOf = Effect.fnUntraced(function* (
  { run, env }: Readable,
  names: readonly string[],
) {
  const args = ["cat-file", "--batch-check=%(objectsize)"];
  const stdin = names.map((name) => `${name}\n`).join("");
  const lines = (yield* git({ cwd: run.top, env, args, stdin })).split("\n");
  return names.map((_name, at) => (/^\d+$/.test(lines[at] ?? "") ? Number(lines[at]) : null));
});

/** Which of these names have such a text, in what `cat-file --batch` wrote about them in turn. */
export const lfsNamesIn = (all: Buffer, names: readonly string[]): ReadonlySet<string> => {
  const texts = new Set<string>();
  let next = 0;
  for (const name of names) {
    const line = all.indexOf("\n", next);
    if (line === -1) break;
    // Git says before each how long it is. One that is gone by now has only this line, without a length.
    const length = / (\d+)$/.exec(all.toString("latin1", next, line))?.[1];
    next = line + 1;
    if (length === undefined) continue;
    const end = next + Number(length);
    if (lfsSumIn(all.toString("latin1", next, end)) !== null) texts.add(name);
    // A line break stands after it.
    next = end + 1;
  }
  return texts;
};

/** Which of these contents are only the small text that git has for a file in Git LFS. */
export const lfsTextsIn = Effect.fnUntraced(function* (from: Readable, names: readonly string[]) {
  if (names.length === 0) return new Set<string>();
  const sizes = yield* sizesOf(from, names);
  const small = names.filter((_name, at) => {
    const size = sizes[at] ?? 0;
    return size > 0 && size <= LONGEST_LFS_TEXT;
  });
  if (small.length === 0) return new Set<string>();
  const stdin = small.map((name) => `${name}\n`).join("");
  return lfsNamesIn(yield* bytesOf(from, { args: ["cat-file", "--batch"], stdin }), small);
});
