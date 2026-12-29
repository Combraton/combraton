// Which files are different between two moments, and how.
import type { FileChange } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

import { askGit, git, gitNames, type Place } from "./folderGit.ts";

/** A file as git keeps it: whether it can be run or is a link, and the name of its content. */
export interface KeptFile {
  readonly mode: string;
  readonly content: string;
}

/** A file that is different. `null` means that it is not there. */
export interface Difference {
  readonly path: string;
  readonly from: KeptFile | null;
  readonly to: KeptFile | null;
}

/** A file by its mode and content as git writes them, or `null` for one that is not there. */
export const keptFile = (mode = "", content = "") => (mode === "000000" ? null : { mode, content });

/** Whether two files have the same content and mode, or are both not there. */
export const isSame = (one: KeptFile | null, other: KeptFile | null) =>
  one?.mode === other?.mode && one?.content === other?.content;

/** Reads the output of `--raw -z`: `:<mode> <mode> <content> <content> <letter>`, then the path. */
export const readRaw = (parts: readonly string[]): readonly Difference[] =>
  parts.flatMap((path, at) => {
    const raw = parts[at - 1];
    if (at % 2 === 0 || raw === undefined) return [];
    const [fromMode, toMode, from, to] = raw.slice(1).split(" ");
    return [{ path, from: keptFile(fromMode, from), to: keptFile(toMode, to) }];
  });

const raw = ["--raw", "-z", "--no-abbrev", "--no-renames"];

/** The files that differ between two trees or commits, in the order of their paths. */
export const differenceOf = Effect.fn("combraton.folders.differenceOf")(function* (
  place: Place,
  from: string,
  to: string,
  env: NodeJS.ProcessEnv = {},
) {
  const args = ["diff-tree", "-r", ...raw, from, to];
  return readRaw(yield* gitNames({ cwd: place.top, env, args }));
});

/** The files whose entry in an index is not the one of a tree. */
export const indexDifference = Effect.fn("combraton.folders.indexDifference")(function* (
  place: Place,
  tree: string,
  env: NodeJS.ProcessEnv,
) {
  const args = ["diff-index", "--cached", ...raw, tree];
  return yield* gitNames({ cwd: place.top, env, args });
});

/** The path of a file as seen from the folder that the run works in. */
export const seenFrom = ({ prefix }: Place, path: string) =>
  path.startsWith(prefix)
    ? path.slice(prefix.length)
    : `${"../".repeat(prefix.split("/").length - 1)}${path}`;

const isLink = (file: KeptFile) => file.mode === "120000";

/** Git writes two patches when a file became a link or the other way round: away, and new. */
const patchCount = ({ from, to }: Difference) =>
  from !== null && to !== null && isLink(from) !== isLink(to) ? 2 : 1;

const isText = (patch: string) => !/\n(Binary files |GIT binary patch)/.test(patch);

const readPatches = Effect.fnUntraced(function* (
  place: Place,
  from: string,
  to: string,
  env: NodeJS.ProcessEnv,
) {
  const call = { cwd: place.top, env, cutAt: 32 * 1024 * 1024 };
  // Git calls a file over a megabyte binary here: nobody reads such a patch.
  const settings = ["-c", "core.bigFileThreshold=1m", "-c", "core.quotePath=false"];
  const plain = ["--no-ext-diff", "--no-textconv", "--no-renames", "--no-color"];
  const prefixes = ["--src-prefix=a/", "--dst-prefix=b/"];
  const args = [...settings, "diff-tree", "-r", "-p", ...plain, ...prefixes, from, to];
  const { exitCode, stdout, stdoutTruncated } = yield* askGit({ ...call, args });
  if (exitCode !== 0) yield* git({ cwd: place.top, env, args });
  // A line of a file always has a sign before it, so only a new patch begins like this. The `m` of a
  // pattern would also begin a line after a lone carriage return, which can stand in a file.
  const patches = stdout.split(/(?<=\n)(?=diff --git )/);
  return stdoutTruncated ? patches.slice(0, -1) : patches;
});

/** The patch of each of these files, or `null` for one that git shows no lines of. */
export const patchesOf = Effect.fn("combraton.folders.patchesOf")(function* (
  place: Place,
  from: string,
  to: string,
  /** All files that differ between the two. */
  files: readonly Difference[],
  env: NodeJS.ProcessEnv = {},
) {
  if (files.length === 0) return new Map<string, string | null>();
  const patches = yield* readPatches(place, from, to, env);
  let next = 0;
  return new Map(
    files.map((file) => {
      const own = patches.slice(next, next + patchCount(file));
      next += patchCount(file);
      const isWhole = own.length === patchCount(file) && own.every(isText);
      return [file.path, isWhole ? own.join("") : null];
    }),
  );
});

/** What a person sees of a difference: a patch for each file that counts, but none for a binary one. */
export const changesBetween = Effect.fn("combraton.folders.changesBetween")(function* (
  place: Place,
  from: string,
  to: string,
  counts: (file: Difference) => boolean,
  env: NodeJS.ProcessEnv = {},
) {
  const files = yield* differenceOf(place, from, to, env);
  const patches = yield* patchesOf(place, from, to, files, env);
  return files.filter(counts).map((file): FileChange => {
    const how = file.from === null ? "added" : file.to === null ? "removed" : "changed";
    const patch = patches.get(file.path) ?? null;
    const content = `${file.from?.content ?? "none"} ${file.to?.content ?? "none"}`;
    const known = { path: seenFrom(place, file.path), how, patch } as const;
    return patch === null ? { ...known, content } : known;
  });
});
