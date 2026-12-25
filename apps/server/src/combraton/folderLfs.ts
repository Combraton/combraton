// Large files that Git LFS keeps beside git. Git itself has only a small text in place of each, and a
// run or a merge must never put that text where a person has the file.
// oxlint-disable effecttsgo/node-builtin-import -- only Node's copy can leave out some files
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";

import { seenFrom } from "./folderDifference.ts";
import { lookAt } from "./folderDisk.ts";
import { askGit, failed, gitNames, largeFilesOf, type Place } from "./folderGit.ts";

const lfsFiles = ["--cached", "--others", "--exclude-standard", "-z", "--", ":(attr:filter=lfs)"];

/**
 * Refuses to go on where files belong to Git LFS and it cannot be used: there would be only the small
 * texts. `project` is the repository whose settings count.
 */
export const refuseWithoutLfs = Effect.fn("combraton.folders.refuseWithoutLfs")(function* (
  files: Place,
  project: Place = files,
) {
  const list = { cwd: files.top, args: ["ls-files", ...lfsFiles], cutAt: 4096 };
  if ((yield* askGit(list)).stdout === "") return;
  const call = { cwd: project.top };
  // Without that setting a run would not find the files, and with it an agent could remove them.
  const store = yield* askGit({ ...call, args: ["config", "--get", "lfs.storage"] });
  if (store.stdout.trim() !== "") {
    return yield* failed(
      "This project keeps the large files of Git LFS in a place of its own (the setting lfs.storage), and a run cannot work with that yet, so nothing was started or changed.",
    );
  }
  const isThere = (yield* askGit({ ...call, args: ["lfs", "version"] })).exitCode === 0;
  const filter = ["config", "--get-regexp", "^filter\\.lfs\\.(process|smudge)$"];
  const isSetUp = (yield* askGit({ ...call, args: filter })).stdout !== "";
  if (isThere && isSetUp) return;
  const [why, mend] = isThere
    ? ["it is not set up here", "Run git lfs install"]
    : ["the program git-lfs was not found", "Install it from git-lfs.com, run git lfs install"];
  return yield* failed(
    `This project keeps large files with Git LFS, and ${why}. A run would have only a small text in place of each of them, so nothing was started or changed. ${mend} and try again.`,
  );
});

const storeOf = (objects: string) =>
  NodePath.join(largeFilesOf(NodePath.dirname(objects)), "objects");

/**
 * Puts copies in place of the hard links that Git LFS makes to large files of the person. With a link,
 * a command such as `chmod -R` in the run would change theirs. `objects` is where git keeps the run's.
 */
export const unlinkLargeFiles = Effect.fn("combraton.folders.unlinkLargeFiles")(function* (
  objects: string,
) {
  const store = storeOf(objects);
  yield* Effect.tryPromise({
    try: async () => {
      if ((await lookAt(store)) === null) return;
      for (const name of await NodeFSP.readdir(store, { recursive: true })) {
        const file = NodePath.join(store, name);
        const found = await lookAt(file);
        if (!found?.isFile() || found.nlink === 1n) continue;
        await NodeFSP.copyFile(file, `${file}.copy`, NodeFSP.constants.COPYFILE_FICLONE);
        await NodeFSP.rename(`${file}.copy`, file);
      }
    },
    catch: (cause) => failed("The large files of the run could not be copied.", cause),
  });
});

/** Copies the large files that a first path made or got, so that they stay when its folder goes. */
export const copyLargeFiles = Effect.fn("combraton.folders.copyLargeFiles")(function* (
  first: Place,
  run: Place,
  project: Place,
) {
  const from = storeOf(first.objects);
  const isNew = async (file: string) =>
    (await NodeFSP.lstat(file)).isDirectory() ||
    (await lookAt(NodePath.join(storeOf(project.objects), NodePath.relative(from, file)))) === null;
  yield* Effect.tryPromise({
    try: async () => {
      if ((await lookAt(from)) === null) return;
      const mode = NodeFSP.constants.COPYFILE_FICLONE;
      await NodeFSP.cp(from, storeOf(run.objects), { recursive: true, mode, filter: isNew });
    },
    catch: (cause) => failed("The large files of the first path could not be copied.", cause),
  });
});

/** A file that is only the small text which git has in place of a large one. */
export interface SmallText {
  readonly path: string;
  /** The sum of the large file. */
  readonly sum: string;
  /** Whether it belongs to Git LFS. Else the text can be all there is, as in the tests of a tool. */
  readonly isLarge: boolean;
}

/** The sum in the small text of a large file, or `null` when a file is no such text. */
const sumIn = async (file: string) => {
  const found = await lookAt(file);
  // Git LFS takes nothing longer for a text of its own.
  if (found === null || !found.isFile() || found.size > 1024n) return null;
  const text = await NodeFSP.readFile(file, "utf8");
  return /^version \S+\n(?:.+\n)*?oid sha256:([0-9a-f]{64})\nsize \d+\s*$/.exec(text)?.[1] ?? null;
};

const readSum = (top: string, path: string) =>
  Effect.tryPromise({
    try: () => sumIn(NodePath.join(top, path)),
    catch: (cause) => failed("The large files could not be read.", cause),
  });

/** Which of these files are only small texts. The index in `env` says which belong to Git LFS. */
export const smallTextsIn = Effect.fn("combraton.folders.smallTextsIn")(function* (
  top: string,
  paths: readonly string[],
  env: NodeJS.ProcessEnv,
) {
  const look = (path: string) => Effect.map(readSum(top, path), (sum) => ({ path, sum }));
  const looked = yield* Effect.forEach(paths, look, { concurrency: 16 });
  const small = looked.flatMap(({ path, sum }) => (sum === null ? [] : [{ path, sum }]));
  if (small.length === 0) return [];
  const args = ["check-attr", "--cached", "-z", "--stdin", "filter"];
  const stdin = small.map(({ path }) => `${path}\0`).join("");
  // Git gives three parts for each file: the path, the word `filter` and the filter.
  const parts = yield* gitNames({ cwd: top, env, args, stdin });
  return small.map((one, at): SmallText => ({ ...one, isLarge: parts[at * 3 + 2] === "lfs" }));
});

const smallFile = "combraton-small";
const placeOfSmall = (run: Place) => NodePath.join(run.gitDir, smallFile);

/** The sums of the large files that the person had not downloaded when the run began. */
export const neverDownloaded = Effect.fn("combraton.folders.neverDownloaded")(function* (
  run: Place,
) {
  const file = placeOfSmall(run);
  const text = yield* Effect.tryPromise({
    try: async () => ((await lookAt(file)) === null ? "" : NodeFSP.readFile(file, "utf8")),
    catch: (cause) => failed("The list of large files could not be read.", cause),
  });
  return new Set(text.split("\n").filter((sum) => sum !== ""));
});

const namesOf = (place: Place, small: readonly SmallText[]) =>
  small.map(({ path }) => seenFrom(place, path)).join(", ");

/** Refuses a saved point of a run whose large files are gone. `known` never were on this computer. */
export const refuseLost = Effect.fn("combraton.folders.refuseLost")(function* (
  run: Place,
  known: ReadonlySet<string>,
  small: readonly SmallText[],
) {
  const lost = small.filter(({ sum, isLarge }) => isLarge && !known.has(sum));
  if (lost.length === 0) return;
  return yield* failed(
    `Git LFS no longer has these large files of the saved point, so nothing was changed: ${namesOf(run, lost)}. A program may have removed them, for example with git lfs prune.`,
  );
});

/** Remembers which large files a new run has only as small texts. `known` is the list of its point. */
export const keepNeverDownloaded = Effect.fn("combraton.folders.keepNeverDownloaded")(function* (
  run: Place,
  known: ReadonlySet<string> | null,
) {
  const paths = yield* gitNames({ cwd: run.top, args: ["ls-files", ...lfsFiles] });
  // The rule for these files can be in no commit yet, and then the index does not have it.
  const small = (yield* smallTextsIn(run.top, paths, {})).map((one) => ({ ...one, isLarge: true }));
  if (known !== null) yield* refuseLost(run, known, small);
  const sums = new Set([...(known ?? []), ...small.map(({ sum }) => sum)]);
  yield* Effect.tryPromise({
    try: () => NodeFSP.writeFile(placeOfSmall(run), [...sums].join("\n")),
    catch: (cause) => failed("The list of large files could not be written.", cause),
  });
});

/** Whether the large file of a small text is on this computer, or stands where the text would go. */
const isWholeHere = Effect.fnUntraced(function* (
  run: Place,
  project: Place,
  { path, sum }: SmallText,
) {
  const large = [run, project].map(({ objects }) =>
    NodePath.join(storeOf(objects), sum.slice(0, 2), sum.slice(2, 4), sum),
  );
  const places = [NodePath.join(run.top, path), NodePath.join(project.top, path), ...large];
  const isWhole = (file: string) =>
    Effect.tryPromise({
      try: async () => (await lookAt(file))?.isFile() === true && (await sumIn(file)) === null,
      catch: (cause) => failed("The large files could not be read.", cause),
    });
  for (const place of places) if (yield* isWhole(place)) return true;
  return false;
});

/**
 * Refuses a merge that would bring only the small text of a large file, also when the agent took the
 * file out of Git LFS. Only a text whose large file nobody here has may pass, as in tests of a tool.
 */
export const refuseSmall = Effect.fn("combraton.folders.refuseSmall")(function* (
  run: Place,
  project: Place,
  small: readonly SmallText[],
) {
  const wrong = yield* Effect.filter(small, (one) =>
    one.isLarge ? Effect.succeed(true) : isWholeHere(run, project, one),
  );
  if (wrong.length === 0) return;
  const known = yield* neverDownloaded(run);
  // To download helps only for a file that still belongs to Git LFS.
  const lost = wrong.filter(({ sum, isLarge }) => !isLarge || !known.has(sum));
  return yield* failed(
    lost.length === 0
      ? `Git LFS has not downloaded these large files yet, so nothing was changed: ${namesOf(project, wrong)}. Run git lfs pull in your project and try again.`
      : `Git has only a small text in place of these large files of the run, so nothing was changed: ${namesOf(project, lost)}. Let the agent write the whole files into the folder of the run once more and try again.`,
  );
});
