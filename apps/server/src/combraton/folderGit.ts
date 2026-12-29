// oxlint-disable-next-line effecttsgo/node-builtin-import -- a plain function takes a path apart
import * as NodePath from "node:path";

import { RunnerError } from "@combraton/runner";
import { VcsProcessSpawnError } from "@combraton-base/contracts";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as PlatformError from "effect/PlatformError";
import * as Schema from "effect/Schema";

import * as VcsProcess from "../vcs/VcsProcess.ts";

const safeSettings = [
  ...VcsProcess.WORKSPACE_GIT_HARDENED_CONFIG_ARGS,
  "-c",
  "core.safecrlf=false",
  "-c",
  // A run's folder lies deep, and on Windows git refuses a path over 260 letters without this.
  "core.longpaths=true",
  "-c",
  // With a split index, git would put a second file into the person's repository.
  "core.splitIndex=false",
  "-c",
  "advice.addEmbeddedRepo=false",
];
const megabyte = 1024 * 1024;

/** One call of git. `trouble` is the sentence for the person when it fails. */
export interface GitCall {
  readonly cwd: string;
  readonly args: readonly string[];
  readonly env?: NodeJS.ProcessEnv;
  readonly stdin?: string;
  readonly trouble?: string;
  /** Cuts the output there, instead of failing when there is far too much of it. */
  readonly cutAt?: number;
  /** Gets the output as it is, piece by piece. The text of it is wrong where it is no text. */
  readonly onBytes?: (part: Uint8Array) => void;
}

/** An error that no other word fits, with its sentence. */
export const failed = (message: string, cause?: unknown) =>
  new RunnerError({ why: "failed", message, cause });

/** The error when git could not write files, with the reason that git gave. */
export const cannotWrite = (stderr: string) => {
  const isFull = /No space left on device|Disk quota exceeded/i.test(stderr);
  const isPartial = /promisor|unable to read sha1 file|not in the cache|missing blob/i.test(stderr);
  const why = isFull
    ? " The disk is full."
    : isPartial
      ? " Git has not downloaded all files of this project yet. Clone it without a filter to run a workflow."
      : /git-lfs|filter lfs/.test(stderr)
        ? " Git LFS could not write a large file."
        : "";
  return failed(`Not all files could be written.${why}`, stderr);
};

/** What Git LFS does in a run and in every call of ours, whatever the person or the project set. */
export const largeFileSettings = [
  // A file that is left out of downloads can still be on this computer, and then a run has it whole.
  ["lfs.fetchinclude", ""],
  ["lfs.fetchexclude", ""],
  // For a file that was never downloaded, a run has the same small text as the person. No address and
  // no program of the person's own to bring it: a run could fetch gigabytes, or ask for a password.
  ["lfs.skipdownloaderrors", "true"],
  ["lfs.url", ""],
  ["lfs.standalonetransferagent", ""],
] as const;

/** Where Git LFS keeps the large files of a repository, unless the person chose another place. */
export const largeFilesOf = (gitDir: string) => NodePath.join(gitDir, "lfs");

/** The folder with the objects of the looks at a run begins like this. It stands beside the others. */
export const looksPrefix = "combraton-look-";

/**
 * Git LFS writes the files it reads, and a setting, into the repository that it runs in. Where git
 * writes objects into the folder of a run, Git LFS does too, and never into the person's repository.
 * It finds the files of both, because git tells it which repositories the run borrows from. What it
 * writes for a look stays with the objects of that look, and goes with them.
 */
const largeFilesInRun = ({ GIT_OBJECT_DIRECTORY: objects }: NodeJS.ProcessEnv = {}) => {
  if (objects === undefined) return [];
  const gitDir = NodePath.dirname(objects);
  const isLook = NodePath.basename(objects).startsWith(looksPrefix);
  // Git gives the command to a shell.
  const inShell = `'${gitDir.replaceAll("'", "'\\''")}'`;
  const settings = [
    `filter.lfs.process=GIT_DIR=${inShell} git-lfs filter-process`,
    "filter.lfs.required=true",
    `lfs.storage=${largeFilesOf(isLook ? objects : gitDir)}`,
    ...largeFileSettings.map(([name, value]) => `${name}=${value}`),
  ];
  return settings.flatMap((setting) => ["-c", setting]);
};

// Without hooks: nothing of ours may start a program that the person or an agent put into a folder.
// It has to be a file that is there, or Git LFS makes a folder of that name for hooks of its own.
// Windows has no `/dev/null`, but it lets nobody remove the program that runs this.
const withoutHooks = Effect.map(HostProcess.isWindows, (isWindows) => [
  "-c",
  `core.hooksPath=${isWindows ? process.execPath : "/dev/null"}`,
]);

/** Runs git and gives everything it said, also when it failed. */
export const askGit = Effect.fn("combraton.folders.askGit")(function* (call: GitCall) {
  const processes = yield* VcsProcess.VcsProcess;
  return yield* processes
    .run({
      operation: "combraton.folders",
      command: "git",
      cwd: call.cwd,
      args: [...safeSettings, ...(yield* withoutHooks), ...largeFilesInRun(call.env), ...call.args],
      // With `git replace`, an agent could show one content under the name of another.
      env: {
        ...call.env,
        GIT_OPTIONAL_LOCKS: "0",
        GIT_NO_REPLACE_OBJECTS: "1",
        // It counts for more than every setting that keeps large files whole.
        GIT_LFS_SKIP_SMUDGE: "0",
      },
      ...(call.stdin === undefined ? {} : { stdin: call.stdin }),
      ...(call.onBytes === undefined ? {} : { onStdoutChunk: call.onBytes }),
      allowNonZeroExit: true,
      timeoutMs: 15 * 60_000,
      maxOutputBytes: call.cutAt ?? 512 * megabyte,
      outputMode: call.cutAt === undefined ? "error" : "truncate",
    })
    .pipe(
      Effect.mapError((cause) =>
        cause._tag === "VcsProcessSpawnError"
          ? failed("Git could not be started.", cause)
          : failed("Git stopped before it was done.", cause),
      ),
    );
});

/** Runs git and gives its output. */
export const git = Effect.fn("combraton.folders.git")(function* (call: GitCall) {
  const { exitCode, stdout, stderr } = yield* askGit(call);
  if (exitCode === 0) return stdout;
  const trouble = call.trouble ?? "Git could not work with this folder.";
  return yield* failed(trouble, `git ${call.args[0]} (${exitCode}): ${stderr}`);
});

/** Runs git with `-z` and gives the parts of its output, mostly names of files. */
export const gitNames = Effect.fn("combraton.folders.gitNames")(function* (call: GitCall) {
  const parts = (yield* git(call)).split("\0").filter((part) => part !== "");
  const unreadable = parts.find((part) => part.includes("\uFFFD"));
  if (unreadable === undefined) return parts;
  return yield* failed(`The name of this file cannot be read, so rename it: ${unreadable}`);
});

/** Which of these files or folders git ignores. A new index in `env` makes it forget tracked ones. */
export const ignoredOf = Effect.fn("combraton.folders.ignoredOf")(function* (
  cwd: string,
  names: readonly string[],
  env: NodeJS.ProcessEnv = {},
) {
  if (names.length === 0) return [];
  // With `./`, a name that begins with `:` has no special meaning for git.
  const stdin = names.map((name) => `./${name}\0`).join("");
  const { exitCode, stdout, stderr } = yield* askGit({
    cwd,
    env,
    args: ["check-ignore", "-z", "--stdin"],
    stdin,
  });
  // It ends with 1 when none is ignored, and with more when it could not tell.
  if (exitCode > 1) return yield* failed("Git could not say which files are ignored.", stderr);
  const found = stdout.split("\0").filter((name) => name !== "");
  return found.map((name) => name.replace(/^\.\//, ""));
});

/** Where a folder lies in its repository. */
export interface Place {
  /** The top of the repository. `folder` may be a folder inside it. */
  readonly top: string;
  /** The way from the top to the folder, with a `/` at its end. Empty at the top. */
  readonly prefix: string;
  readonly gitDir: string;
  /** Where the repository keeps its objects. */
  readonly objects: string;
}

/** The error for a folder that somebody deleted or moved. */
const folderMissing = (folder: string) =>
  new RunnerError({ why: "folderMissing", message: `This folder is gone: ${folder}` });

const gitMissing = (cause: unknown) =>
  failed(
    "Git is missing on this computer, and no run can work without it. Install it first.",
    cause,
  );

const isNotStarted = Schema.is(VcsProcessSpawnError);
// The folder is there, so what was not found is git.
const isNotFound = ({ cause }: RunnerError) =>
  isNotStarted(cause) &&
  cause.cause instanceof PlatformError.PlatformError &&
  cause.cause.reason._tag === "NotFound";

const isDenied = ({ reason }: PlatformError.PlatformError) => reason._tag === "PermissionDenied";

const folderClosed = Effect.fnUntraced(function* (folder: string) {
  const help =
    (yield* HostProcess.Platform) === "darwin"
      ? "Allow it in System Settings, under Privacy & Security, Files and Folders."
      : "Give your account the right to read it.";
  return yield* failed(`Combraton has no right to open this folder: ${folder}. ${help}`);
});

/** Fails where the app may not look into a folder. Then what git says of it is not the reason. */
const refuseClosed = Effect.fnUntraced(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const isClosed = yield* fs.readDirectory(folder).pipe(
    Effect.as(false),
    Effect.catch((error) => Effect.succeed(isDenied(error))),
    // A slow drive is not a closed one.
    Effect.timeoutOrElse({ duration: "1 second", orElse: () => Effect.succeed(false) }),
  );
  if (isClosed) return yield* folderClosed(folder);
});

/** Finds the repository of a folder, or gives the reason git has for not finding one. */
export const findPlace = Effect.fn("combraton.folders.findPlace")(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const isThere = yield* fs
    .exists(folder)
    .pipe(
      Effect.catch((error) => (isDenied(error) ? folderClosed(folder) : Effect.succeed(false))),
    );
  if (!isThere) return yield* folderMissing(folder);
  const where = ["--show-toplevel", "--show-prefix", "--absolute-git-dir"];
  const args = ["rev-parse", "--path-format=absolute", ...where, "--git-path", "objects"];
  const { exitCode, stdout, stderr } = yield* askGit({ cwd: folder, args }).pipe(
    Effect.tapError(() => refuseClosed(folder)),
    Effect.mapError((error) => (isNotFound(error) ? gitMissing(error.cause) : error)),
  );
  const [top = "", prefix = "", gitDir = "", objects = ""] = stdout.split("\n");
  // A Mac without git has a program of that name, which only says so.
  if (exitCode !== 0 && /^(xcode-select|xcrun): /m.test(stderr)) return yield* gitMissing(stderr);
  if (exitCode !== 0) {
    yield* refuseClosed(folder);
    return { reason: stderr };
  }
  // On Windows git writes `C:/a`, and every other part of the app `C:\a`.
  return { top: path.normalize(top), prefix, gitDir, objects };
});

/** Whether git gave this reason because the folder is a bare repository, or lies inside a `.git`. */
export const isWithoutFiles = (reason: string) =>
  /must be run in a work tree|cannot use bare repository/.test(reason);

/** Where a folder lies. It fails when the folder is in no repository. */
export const placeOf = Effect.fn("combraton.folders.placeOf")(function* (folder: string) {
  const place: Place | { readonly reason: string } = yield* findPlace(folder);
  if ("top" in place) return place;
  return yield* failed("This folder is not in a git repository.", place.reason);
});

// The way git reads a path between quotation marks, needed for one with a `:` or a `"`.
const quoted = (path: string) => JSON.stringify(path);

/** The line for a repository that borrows objects. Git LFS cannot read one in quotation marks. */
export const alternatesLine = (objects: string) =>
  `${objects.includes("\n") ? quoted(objects) : objects}\n`;

/** Whether a repository with these lines borrows from there. Older runs always have quotation marks. */
export const isBorrowed = (alternates: string, objects: string) => {
  const lines = alternates.split("\n");
  return lines.includes(objects) || lines.includes(quoted(objects));
};

/** Lets git write new objects into one repository only, and read those of others too. */
export const objectsIn = Effect.fnUntraced(function* (write: string, read: readonly string[]) {
  const between = (yield* HostProcess.isWindows) ? ";" : ":";
  return {
    GIT_OBJECT_DIRECTORY: write,
    GIT_ALTERNATE_OBJECT_DIRECTORIES: read.map(quoted).join(between),
  };
});

/** The commit that a name stands for, or `null`. */
export const commitOf = Effect.fn("combraton.folders.commitOf")(function* (
  cwd: string,
  name: string,
) {
  if (name.startsWith("-")) return null;
  const args = ["rev-parse", "--verify", "--quiet", `${name}^{commit}`];
  const { exitCode, stdout } = yield* askGit({ cwd, args });
  return exitCode === 0 ? stdout.trim() : null;
});
