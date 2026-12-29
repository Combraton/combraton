// How the files of a run differ between two moments. It may be asked while an agent still writes, so
// nothing here changes the folder or refuses what the agent left in it.
import { firstLines, isInLfs } from "@combraton/drawing";
import type { PictureSide } from "@combraton/drawing/views";
import type { Between, FileDifference, FileLines, Moment, PictureAsked } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { changesBetween, type KeptFile, keptFile, seenFrom } from "./folderDifference.ts";
import { askGit, failed, git, gitNames, type Place } from "./folderGit.ts";
import { type Looks, makeLooks, readingLooks } from "./folderLooks.ts";
import { keptPicture } from "./folderPicture.ts";
import { copiedInto, countedIn, openPoint } from "./folderPoints.ts";
import { runOf, type RunRepository } from "./folderRepository.ts";

/** Git calls a file over this size binary here. Nobody reads the lines of such a file. */
const largest = 10 * 1024 * 1024;
/** A longer patch is cut there. Only its first lines are shown then. */
const LONGEST_PATCH = 2 * 1024 * 1024;

const settings = ["-c", `core.bigFileThreshold=${largest}`, "-c", "core.quotePath=false"];
const renames = ["-M", "-l1000", "--no-rename-empty"];
const plain = [
  "--no-ext-diff",
  "--no-textconv",
  "--no-color",
  "--src-prefix=a/",
  "--dst-prefix=b/",
];

const isState = (text: string) => /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(text);

/** Two moments as git names them, and what git needs to read both. */
const openBoth = Effect.fnUntraced(function* (
  looks: Looks,
  run: RunRepository,
  { from, to }: Between,
) {
  const sources: string[] = [];
  const nameOf = Effect.fnUntraced(function* (moment: Moment) {
    if (moment === "start") return run.start;
    if (moment === "now") return yield* looks.now(run);
    if ("state" in moment) {
      return isState(moment.state) ? moment.state : yield* failed("This is no name of files.");
    }
    const { commit, source } = yield* openPoint(moment, run);
    sources.push(source.objects);
    return commit;
  });
  const [before, after] = [yield* nameOf(from), yield* nameOf(to)];
  return { run, before, after, env: yield* readingLooks(run, sources) };
});

type Opened = Effect.Success<ReturnType<typeof openBoth>>;

/** A file that is different, with the names of its contents. */
interface Found {
  /** From the top of the repository, as git says it. */
  readonly path: string;
  readonly movedFrom: string | null;
  readonly from: KeptFile | null;
  readonly to: KeptFile | null;
  readonly added: number | null;
  readonly removed: number | null;
}

/** How many lines, or `null` for the `-` of a file that git takes for binary. */
const countOf = (text: string | undefined) =>
  text === undefined || !/^\d+$/.test(text) ? null : Number(text);

/** Reads `--raw --numstat -z -M`: all files in the raw form first, then the numbers of each. */
const readFound = (parts: readonly string[]): readonly Found[] => {
  const found: Omit<Found, "added" | "removed">[] = [];
  let at = 0;
  while (parts[at]?.startsWith(":") === true) {
    const [fromMode, toMode, from, to, letter = ""] = (parts[at] ?? "").slice(1).split(" ");
    const isMoved = letter.startsWith("R");
    const [first = "", second = ""] = parts.slice(at + 1, at + 3);
    found.push({
      path: isMoved ? second : first,
      movedFrom: isMoved ? first : null,
      from: keptFile(fromMode, from),
      to: keptFile(toMode, to),
    });
    at += isMoved ? 3 : 2;
  }
  const numbers = new Map<string, readonly [number | null, number | null]>();
  while (at < parts.length) {
    const [added, removed, ...rest] = (parts[at] ?? "").split("\t");
    const name = rest.join("\t");
    // After a rename, the two paths follow by themselves.
    numbers.set(name === "" ? (parts[at + 2] ?? "") : name, [countOf(added), countOf(removed)]);
    at += name === "" ? 3 : 1;
  }
  return found.map((file) => {
    const [added, removed] = numbers.get(file.path) ?? [null, null];
    return { ...file, added, removed };
  });
};

const findAll = Effect.fnUntraced(function* ({ run, before, after, env }: Opened) {
  const kinds = ["-r", "--raw", "--numstat", "-z", "--no-abbrev", ...renames, ...plain];
  // Git leaves the copied files out itself, or it could say that a new file was one of them before.
  const copied = (yield* copiedInto(run)).map((name) => `:(top,exclude,literal)${name}`);
  const paths = copied.length === 0 ? [] : ["--", ":(top)", ...copied];
  const args = [...settings, "diff-tree", ...kinds, before, after, ...paths];
  return readFound(yield* gitNames({ cwd: run.top, env, args }));
});

const howOf = ({ from, to, movedFrom }: Found) =>
  from === null ? "added" : to === null ? "removed" : movedFrom === null ? "changed" : "renamed";

const shown = (run: Place, file: Found): FileDifference => ({
  path: seenFrom(run, file.path),
  ...(file.movedFrom === null ? {} : { movedFrom: seenFrom(run, file.movedFrom) }),
  how: howOf(file),
  added: file.added,
  removed: file.removed,
});

/** How the files differ between two moments, by name and number. */
const compareFiles = Effect.fn("combraton.folders.compareFiles")(function* (opened: Opened) {
  const { run, after, env } = opened;
  const args = ["rev-parse", "--verify", `${after}^{tree}`];
  const state = (yield* git({ cwd: run.top, env, args })).trim();
  return { state, files: (yield* findAll(opened)).map((file) => shown(run, file)) };
});

/** The size of each content, or `null` for a file that is not there and for a repository. */
const sizesOf = Effect.fnUntraced(function* ({ run, env }: Opened, { from, to }: Found) {
  const names = [from?.content ?? "", to?.content ?? ""];
  const args = ["cat-file", "--batch-check=%(objectsize)"];
  const stdin = names.map((name) => `${name === "" ? "none" : name}\n`).join("");
  const sizes = (yield* git({ cwd: run.top, env, args, stdin })).split("\n").map(countOf);
  return { bytesBefore: sizes[0] ?? null, bytesNow: sizes[1] ?? null };
});

const readPatch = Effect.fnUntraced(function* (opened: Opened, { path, movedFrom }: Found) {
  const { run, before, after, env } = opened;
  const names = movedFrom === null ? [path] : [movedFrom, path];
  const args = [...settings, "diff-tree", "-r", "-p", ...renames, ...plain, before, after, "--"];
  const { exitCode, stdout, stderr, stdoutTruncated } = yield* askGit({
    cwd: run.top,
    env: { ...env, GIT_LITERAL_PATHSPECS: "1" },
    args: [...args, ...names],
    cutAt: LONGEST_PATCH,
  });
  if (exitCode !== 0 && !stdoutTruncated) {
    return yield* failed("Git could not show the lines of this file.", stderr);
  }
  return { text: stdout, isWhole: !stdoutTruncated };
});

/** The page only picks one of the changed files with a path. It is never opened. */
const findOne = (opened: Opened, path: string) =>
  Effect.map(findAll(opened), (all) => all.find((one) => seenFrom(opened.run, one.path) === path));

/** The lines of one file, or why there are none. `null` when the file is not different. */
const linesOfFile = Effect.fn("combraton.folders.linesOfFile")(function* (
  opened: Opened,
  path: string,
) {
  const file = yield* findOne(opened, path);
  if (file === undefined) return null;
  const sizes = yield* sizesOf(opened, file);
  const known = { ...shown(opened.run, file), ...sizes, patch: null, isCut: false };
  const none = (noLines: FileLines["noLines"]): FileLines => ({ ...known, noLines });
  if (file.added === null) {
    const isLarge = Math.max(sizes.bytesBefore ?? 0, sizes.bytesNow ?? 0) > largest;
    return none(isLarge ? "tooLarge" : "notText");
  }
  if (file.added === 0 && file.removed === 0) return none("sameText");
  const whole = yield* readPatch(opened, file);
  // The sizes would be those of the small texts.
  if (isInLfs(whole.text)) return { ...none("inLfs"), bytesBefore: null, bytesNow: null };
  const patch = firstLines(whole);
  return patch === null ? none("tooLarge") : { ...known, ...patch, noLines: null };
});

/** One side of a changed picture. `null` when the file is not different. */
const pictureOfFile = Effect.fn("combraton.folders.pictureOfFile")(function* (
  opened: Opened,
  path: string,
  side: PictureSide,
) {
  const file = yield* findOne(opened, path);
  if (file === undefined) return null;
  const { bytesBefore, bytesNow } = yield* sizesOf(opened, file);
  return yield* side === "before"
    ? keptPicture(opened, file.from, bytesBefore)
    : keptPicture(opened, file.to, bytesNow);
});

/** The patches of all files between two moments. */
const patchesOfAll = Effect.fn("combraton.folders.patchesOfAll")(function* (opened: Opened) {
  const { run, before, after, env } = opened;
  return yield* changesBetween(run, before, after, yield* countedIn(run), env);
});

/** The four questions about two moments of a run. They share the looks at its folder. */
export const makeComparing = Effect.gen(function* () {
  const looks = yield* makeLooks;
  const between = Effect.fnUntraced(function* <A, E, R>(
    both: Between,
    ask: (opened: Opened) => Effect.Effect<A, E, R>,
  ) {
    const run = yield* runOf(both.folder);
    const answer = Effect.flatMap(openBoth(looks, run, both), ask);
    // The next look takes away what this one found, so it has to wait.
    return yield* both.from === "now" || both.to === "now" ? looks.alone(run, answer) : answer;
  });
  return {
    compare: (both: Between) => between(both, compareFiles),
    linesOf: ({ path, ...both }: Between & { readonly path: string }) =>
      between(both, (opened) => linesOfFile(opened, path)),
    pictureOf: ({ path, side, ...both }: PictureAsked) =>
      between(both, (opened) => pictureOfFile(opened, path, side)),
    patchesBetween: (both: Between) => between(both, patchesOfAll),
  };
});
