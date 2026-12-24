// The files of a folder as they are at one moment, kept as a commit that is on no branch.
import { type FilePoint, RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schedule from "effect/Schedule";

import {
  askGit,
  commitOf,
  failed,
  git,
  gitNames,
  objectsIn,
  type Place,
  placeOf,
} from "./folderGit.ts";

/** The names of our own points begin like this. They hold the whole repository. */
export const ownPoints = "refs/combraton/points/";

const nobody = { name: "Combraton", email: "combraton@localhost" };
const identity = {
  GIT_AUTHOR_NAME: nobody.name,
  GIT_AUTHOR_EMAIL: nobody.email,
  GIT_COMMITTER_NAME: nobody.name,
  GIT_COMMITTER_EMAIL: nobody.email,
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

/** Takes back marks by which the person told git not to look at a file. We need the real files. */
const lookAtAllFiles = Effect.fnUntraced(function* (call: {
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
}) {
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
  if (sparse.stdout.trim() === "true") return;
  yield* unmark("--no-skip-worktree", (mark) => mark.toUpperCase() === "S");
});

const cannotRead = (stderr: string) => {
  const nested = /'(.+?)\/?' does not have a commit checked out/.exec(stderr)?.[1];
  return nested === undefined
    ? "Git could not read all files of this folder."
    : `The folder ${nested} is a git repository of its own without a commit. Give it one or remove its .git folder.`;
};

/**
 * Gives the files as they are now as a tree: all but the ignored ones. Neither the folder nor its
 * index changes. `env` says where new objects go, which is the folder's own repository without it.
 */
export const treeOfNow = Effect.fn("combraton.folders.treeOfNow")(function* (
  place: Place,
  env: NodeJS.ProcessEnv = {},
) {
  const index = yield* scratchIndex;
  const call = { cwd: place.top, env: { ...env, ...index } };
  const copied = yield* copyIndex(place, index.GIT_INDEX_FILE).pipe(
    Effect.mapError((cause) => failed("The index of git could not be read.", cause)),
  );
  if (!copied && (yield* commitOf(place.top, "HEAD")) !== null) {
    yield* git({ ...call, args: ["read-tree", "HEAD"] });
  }
  yield* lookAtAllFiles(call);
  const args = ["add", "--all"];
  // A program that is still running may delete a file while git reads the folder.
  yield* askGit({ ...call, args }).pipe(
    Effect.filterOrFail(
      ({ exitCode }) => exitCode === 0,
      ({ stderr }) => failed(cannotRead(stderr), stderr),
    ),
    Effect.retry({ times: 2, schedule: Schedule.spaced("200 millis") }),
  );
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
  if (commit !== null) {
    return { source, commit, env: yield* objectsIn(reader.objects, [source.objects]) };
  }
  return yield* new RunnerError({ why: "notFound", message: "This saved point is gone." });
});
