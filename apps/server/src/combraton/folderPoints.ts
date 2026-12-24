// The files of a folder as they are at one moment, kept as a commit that is on no branch.
import { type FilePoint, RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schedule from "effect/Schedule";

import { type Difference, indexDifference, readRaw } from "./folderDifference.ts";
import { hasRealFolders, lookAt } from "./folderDisk.ts";
import {
  askGit,
  commitOf,
  failed,
  git,
  gitNames,
  ignoredOf,
  objectsIn,
  type Place,
  placeOf,
} from "./folderGit.ts";
import { startOf } from "./folderRepository.ts";

/** The names of our own points begin like this. They hold the whole repository. */
export const ownPoints = "refs/combraton/points/";

const nobody = { name: "Combraton", email: "combraton@localhost" };
const identity = {
  GIT_AUTHOR_NAME: nobody.name,
  GIT_AUTHOR_EMAIL: nobody.email,
  GIT_COMMITTER_NAME: nobody.name,
  GIT_COMMITTER_EMAIL: nobody.email,
};

const copiedFile = "combraton-copied";

/** The names of the ignored files that a run got as copies. Nothing of ours may hold them. */
export const copiedInto = Effect.fn("combraton.folders.copiedInto")(
  function* (place: Place) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = path.join(place.gitDir, copiedFile);
    if (!(yield* fs.exists(file))) return [];
    const text = yield* fs.readFileString(file);
    return text.split("\0").filter((name) => name !== "");
  },
  Effect.mapError((cause) => failed("The list of copied files could not be read.", cause)),
);

/**
 * Which differences of a run count: all but those of copied files. Its start or an older point may
 * still have such a file from a time when git did not ignore it. Then it looks as if it was removed.
 */
export const countedIn = (run: Place) =>
  Effect.map(
    copiedInto(run),
    (copied) =>
      ({ path }: Difference) =>
        !copied.some((name) => path === name || path.startsWith(`${name}/`)),
  );

/** Keeps those names, and lets git ignore the files in the run's folder whatever `.gitignore` says. */
export const keepCopied = Effect.fn("combraton.folders.keepCopied")(
  function* (place: Place, names: readonly string[]) {
    if (names.length === 0) return;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    yield* fs.writeFileString(path.join(place.gitDir, copiedFile), names.join("\0"));
    const rules = names
      .filter((name) => !name.includes("\n"))
      .map((name) => `/${name.replaceAll(/[\\*?[\] ]/g, "\\$&")}\n`);
    const exclude = path.join(place.gitDir, "info", "exclude");
    yield* fs.writeFileString(exclude, `\n${rules.join("")}`, { flag: "a" });
  },
  Effect.mapError((cause) => failed("The list of copied files could not be written.", cause)),
);

/** Where to run git, and with which index of ours. */
interface IndexCall {
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
}

/** Takes files out of an index of ours, and whole folders too. The files themselves stay. */
const takeOut = Effect.fnUntraced(function* (call: IndexCall, names: readonly string[]) {
  if (names.length === 0) return;
  const list = ["--pathspec-from-file=-", "--pathspec-file-nul"];
  yield* git({
    cwd: call.cwd,
    env: { ...call.env, GIT_LITERAL_PATHSPECS: "1" },
    args: ["rm", "--cached", "-r", "--force", "--quiet", "--ignore-unmatch", ...list],
    stdin: names.map((name) => `${name}\0`).join(""),
  });
});

const changeEntries = (call: IndexCall, options: readonly string[], names: readonly string[]) => {
  if (names.length === 0) return Effect.void;
  const args = ["update-index", "-z", ...options, "--stdin"];
  return Effect.asVoid(git({ ...call, args, stdin: names.map((name) => `${name}\0`).join("") }));
};

/** A new index of our own that is gone when the scope closes, as a setting for git. */
export const scratchIndex = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folder = yield* fs.makeTempDirectoryScoped({ prefix: "combraton-index-" });
  return { GIT_INDEX_FILE: path.join(folder, "index") };
}).pipe(Effect.mapError((cause) => failed("There is no room for temporary files.", cause)));

/** Copies the index, because it knows which files did not change, so that git need not read them. */
const copyIndex = Effect.fnUntraced(function* (place: Place, copy: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const index = path.join(place.gitDir, "index");
  if (!(yield* fs.exists(index))) return false;
  const { mtime } = yield* fs.stat(index);
  yield* fs.copyFile(index, copy);
  // Git reads a file again when it is not older than the index. A newer copy would hide an edit
  // made in the same second.
  const seconds = Option.match(mtime, { onNone: () => 0, onSome: (at) => at.getTime() / 1000 });
  yield* fs.utimes(copy, Math.floor(seconds) - 1, Math.floor(seconds) - 1);
  return true;
});

/**
 * Takes back marks by which the person told git not to look at a file. We need the real files.
 * It says whether the checkout is sparse: then some files are not on the disk on purpose.
 */
const lookAtAllFiles = Effect.fnUntraced(function* (call: IndexCall) {
  const marked = (yield* gitNames({ ...call, args: ["ls-files", "-v", "-z"] })).filter(
    (line) => !line.startsWith("H "),
  );
  const unmark = (option: string, isMarked: (mark: string) => boolean) => {
    const names = marked.filter((line) => isMarked(line.slice(0, 1))).map((line) => line.slice(2));
    if (names.length === 0) return Effect.void;
    const args = ["update-index", option, "-z", "--stdin"];
    return git({ ...call, args, stdin: `${names.join("\0")}\0` });
  };
  yield* unmark("--no-assume-unchanged", (mark) => mark !== mark.toUpperCase());
  const sparse = yield* askGit({ ...call, args: ["config", "--type=bool", "core.sparseCheckout"] });
  // With a sparse checkout, the mark means that the file is not on the disk on purpose.
  if (sparse.stdout.trim() === "true") return true;
  yield* unmark("--no-skip-worktree", (mark) => mark.toUpperCase() === "S");
  return false;
});

const cannotRead = (stderr: string) => {
  const nested = /'(.+?)\/?' does not have a commit checked out/.exec(stderr)?.[1];
  return nested === undefined
    ? "Git could not read all files of this folder."
    : `The folder ${nested} is a git repository of its own without a commit. Remove ${nested}/.git and try again.`;
};

/** Those names for which something is true on the disk. */
const lookAtEach = (names: readonly string[], isSo: (name: string) => Promise<boolean>) =>
  Effect.filter(names, (name) =>
    Effect.tryPromise({
      try: () => isSo(name),
      catch: (cause) => failed("The files of this folder could not be read.", cause),
    }),
  );

/** The repositories inside. The index has only their names, and none of their files. */
const innerIn = Effect.fnUntraced(function* (call: IndexCall) {
  const entries = yield* gitNames({ ...call, args: ["ls-files", "--stage", "-z"] });
  return entries
    .filter((line) => line.startsWith("160000 "))
    .map((line) => line.slice(line.indexOf("\t") + 1));
});

/** Once the `.git` of a repository inside is gone, its files count like all others. */
const forgetGoneRepositories = Effect.fnUntraced(function* (call: IndexCall) {
  const inner = yield* innerIn(call);
  const isThere = (name: string) => lookAt(`${call.cwd}/${name}/.git`);
  const gone = yield* lookAtEach(inner, async (name) => (await isThere(name)) === null);
  yield* changeEntries(call, ["--force-remove"], gone);
});

/**
 * Files that a run started with, that are still there, and that git ignores only since then. They
 * are not removed, and a merge that takes them for removed would delete them.
 */
const ignoredSince = Effect.fnUntraced(function* (place: Place, call: IndexCall, start: string) {
  const difference = readRaw(yield* indexDifference(place, start, call.env));
  // Git cannot say anything about a file in a repository inside, and nothing goes on with one.
  const inner = yield* innerIn(call);
  const missing = difference
    .filter(({ to }) => to === null)
    .map(({ path }) => path)
    .filter((path) => !inner.some((name) => path.startsWith(`${name}/`)));
  const there = yield* lookAtEach(missing, async (name) => {
    if (!(await hasRealFolders(call.cwd, name))) return false;
    const found = await lookAt(`${call.cwd}/${name}`);
    return found !== null && !found.isDirectory();
  });
  return yield* ignoredOf(call.cwd, there, call.env);
});

/** How to read the files of a folder. */
interface HowToRead {
  /** Where new objects go. Without it, that is the folder's own repository. */
  readonly env?: NodeJS.ProcessEnv;
  /** Ignored files to keep nevertheless. */
  readonly also?: readonly string[];
}

/**
 * Gives the files as they are now as a tree: all but the ignored ones, and never one that a run got
 * as a copy. A file that a run started with stays in. Neither the folder nor its index changes.
 */
export const treeOfNow = Effect.fn("combraton.folders.treeOfNow")(function* (
  place: Place,
  { env = {}, also = [] }: HowToRead = {},
) {
  const index = yield* scratchIndex;
  const call = { cwd: place.top, env: { ...env, ...index } };
  const copied = yield* copyIndex(place, index.GIT_INDEX_FILE).pipe(
    Effect.mapError((cause) => failed("The index of git could not be read.", cause)),
  );
  if (!copied && (yield* commitOf(place.top, "HEAD")) !== null) {
    yield* git({ ...call, args: ["read-tree", "HEAD"] });
  }
  const isSparse = yield* lookAtAllFiles(call);
  const start = yield* startOf(place);
  if (start !== null) yield* forgetGoneRepositories(call);
  // Without `--sparse`, git refuses files in the part that is left out.
  const args = ["add", "--all", ...(isSparse ? ["--sparse"] : [])];
  // A program that is still running may delete a file while git reads the folder.
  yield* askGit({ ...call, args }).pipe(
    Effect.filterOrFail(
      ({ exitCode }) => exitCode === 0,
      ({ stderr }) => failed(cannotRead(stderr), stderr),
    ),
    Effect.retry({ times: 2, schedule: Schedule.spaced("200 millis") }),
  );
  const since = start === null ? [] : yield* ignoredSince(place, call, start);
  yield* changeEntries(call, ["--add", "--remove"], [...also, ...since]);
  yield* takeOut(call, yield* copiedInto(place));
  return (yield* git({ ...call, args: ["write-tree"] })).trim();
}, Effect.scoped);

/** Makes a commit of a tree. No branch, no history and no hook sees it. */
export const commitTree = Effect.fn("combraton.folders.commitTree")(function* (commit: {
  readonly cwd: string;
  readonly tree: string;
  readonly parent: string | null;
  readonly env?: NodeJS.ProcessEnv;
}) {
  const parent = commit.parent === null ? [] : ["-p", commit.parent];
  const args = ["commit-tree", commit.tree, ...parent, "-m", "Files saved by Combraton"];
  const made = yield* git({ cwd: commit.cwd, args, env: { ...commit.env, ...identity } });
  return made.trim();
});

/** Keeps a tree of a folder under a name, so that git never throws it away. */
export const keepPoint = Effect.fn("combraton.folders.keepPoint")(function* (
  place: Place,
  tree: string,
) {
  const parent = yield* commitOf(place.top, "HEAD");
  const commit = yield* commitTree({ cwd: place.top, tree, parent });
  const ref = `${ownPoints}${commit}`;
  yield* git({ cwd: place.top, args: ["update-ref", ref, commit] });
  return ref;
});

/** The commit of a point, and what git in the folder of `reader` needs to read it. */
export const openPoint = Effect.fn("combraton.folders.openPoint")(function* (
  point: FilePoint,
  reader: Place,
) {
  // A second path has its own copy of the points it needs, also when the first folder is gone.
  const source = yield* placeOf(point.folder).pipe(Effect.orElseSucceed(() => reader));
  const commit = yield* commitOf(source.top, point.ref);
  if (commit === null) {
    return yield* new RunnerError({ why: "notFound", message: "This saved point is gone." });
  }
  // The app leaves ignored files out of its points, also one that the run started with. It would
  // look as if the run had removed it.
  if (!point.ref.startsWith(ownPoints) && (yield* startOf(source)) !== null) {
    return yield* failed(
      "This point was made by a chat and not by the run, so files may be missing in it. Choose a point of the run.",
    );
  }
  return { source, commit, env: yield* objectsIn(reader.objects, [source.objects]) };
});
