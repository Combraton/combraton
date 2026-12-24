// Makes the folder of a run and puts the person's files, or those of a saved point, into it.
// oxlint-disable effecttsgo/node-builtin-import -- only Node's copy keeps relative links as they are
import * as NodeFSP from "node:fs/promises";

import { type FilePoint, type NewRunFolder, RunnerError } from "@combraton/runner";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as ProcessRunner from "../processRunner.ts";
import { unsetInheritedRepositoryEnv } from "../vcs/VcsProcess.ts";
import { indexDifference } from "./folderDifference.ts";
import {
  askGit,
  cannotWrite,
  commitOf,
  failed,
  git,
  ignoredOf,
  objectsIn,
  type Place,
} from "./folderGit.ts";
import {
  commitTree,
  copiedInto,
  keepCopied,
  openPoint,
  treeOfNow,
  withoutFiles,
} from "./folderPoints.ts";
import {
  copyCommits,
  keepStart,
  makeRepository,
  refuseNested,
  runOf,
  stagedAtStart,
} from "./folderRepository.ts";

/** The files a new folder gets, where its run starts, and what was staged then. */
interface Beginning {
  readonly files: string;
  readonly start: string;
  readonly staged: readonly string[];
  readonly env: NodeJS.ProcessEnv;
  /** What the first path of this run got as copies. */
  readonly copied: readonly string[];
}

/** What the person has staged now, where it is not what the run starts with. */
const readStaged = (run: Place, project: Place, start: string) =>
  Effect.flatMap(objectsIn(run.objects, [project.objects]), (env) =>
    indexDifference(project, start, env),
  );

const beginNow = Effect.fnUntraced(function* (run: Place, project: Place, head: string) {
  const env = yield* objectsIn(run.objects, [project.objects]);
  const tree = yield* treeOfNow(project, { env });
  const start = yield* commitTree({ cwd: run.top, tree, parent: head });
  const staged = yield* readStaged(run, project, start);
  return { files: start, start, staged, env, copied: [] } satisfies Beginning;
});

const beginAt = Effect.fnUntraced(function* (run: Place, project: Place, point: FilePoint) {
  const { source, commit, env } = yield* openPoint(point, run);
  const first = yield* runOf(source.top).pipe(Effect.orElseSucceed(() => null));
  // A point of a normal chat belongs to no run, so the new run starts there.
  if (first !== null) {
    const copied = yield* copiedInto(first);
    const files = yield* withoutFiles(run, commit, copied, env);
    return { files, start: first.start, staged: yield* stagedAtStart(first), env, copied };
  }
  const staged = yield* readStaged(run, project, commit);
  return { files: commit, start: commit, staged, env, copied: [] } satisfies Beginning;
});

/**
 * Writes the files. The branch stands on the last commit that the person or an agent made, never on
 * one of ours, so the files that were not committed are not committed here either.
 */
const putFiles = Effect.fnUntraced(function* (
  run: Place,
  project: Place,
  files: string,
  head: string,
) {
  const call = { cwd: run.top };
  const branch = (yield* askGit({ cwd: project.top, args: ["symbolic-ref", "--quiet", "HEAD"] }))
    .stdout;
  if (branch !== "") yield* git({ ...call, args: ["symbolic-ref", "HEAD", branch.trim()] });
  const target = branch === "" ? ["--no-deref", "HEAD"] : ["HEAD"];
  yield* git({ ...call, args: ["update-ref", ...target, head] });
  yield* git({ ...call, args: ["read-tree", files] });
  const written = yield* askGit({ ...call, args: ["checkout-index", "--all", "--index"] });
  if (written.exitCode !== 0) return yield* cannotWrite(written.stderr);
  yield* git({ ...call, args: ["read-tree", "-m", "HEAD"] });
});

const isPlain = (name: string) =>
  !name.startsWith("/") && !/^[a-z]:/i.test(name) && !name.split(/[\\/]/).includes("..");

/** Copies the ignored files that the person allowed, and no other file. Gives their names. */
const copyIgnored = Effect.fnUntraced(function* (
  from: string,
  to: string,
  names: readonly string[],
) {
  const path = yield* Path.Path;
  const copy = (name: string) =>
    NodeFSP.cp(path.join(from, name), path.join(to, name), {
      recursive: true,
      force: false,
      preserveTimestamps: true,
      verbatimSymlinks: true,
      mode: NodeFSP.constants.COPYFILE_FICLONE,
      filter: async (file) => {
        const found = await NodeFSP.lstat(file);
        return found.isFile() || found.isDirectory() || found.isSymbolicLink();
      },
    }).catch((error: NodeJS.ErrnoException) => {
      // The person may have deleted it since they were asked.
      if (error.code !== "ENOENT") throw error;
    });
  const allowed = yield* ignoredOf(from, names.filter(isPlain));
  yield* Effect.forEach(
    allowed,
    (name) =>
      Effect.tryPromise({
        try: () => copy(name),
        catch: (cause) => failed(`This file could not be copied: ${name}`, cause),
      }),
    { discard: true },
  );
  return allowed;
});

/** Runs the command that prepares a folder, for example an install, and gives what it printed. */
export const prepareFolder = Effect.fn("combraton.folders.prepareFolder")(function* (
  folder: string,
  command: string,
) {
  const runner = yield* ProcessRunner.ProcessRunner;
  const isWindows = yield* HostProcess.isWindows;
  const server = yield* HostProcess.Environment;
  const result = yield* runner
    .run({
      command: isWindows ? "cmd.exe" : "/bin/sh",
      // Nobody can answer a question. The server does not write an empty answer itself, because
      // that fails when the command is over by then. Only Windows has no way to say it here.
      args: [isWindows ? command : `exec </dev/null\n${command}`],
      ...(isWindows ? { stdin: "" } : {}),
      shell: true,
      cwd: folder,
      env: unsetInheritedRepositoryEnv(server, yield* HostProcess.Platform),
      timeout: "1 hour",
      timeoutBehavior: "timedOutResult",
      maxOutputBytes: 32 * 1024 * 1024,
      outputMode: "truncate",
    })
    .pipe(
      Effect.mapError((cause) =>
        cause._tag === "ProcessSpawnError"
          ? failed("The command that prepares the folder could not be started.", cause)
          : failed("The command that prepares the folder was cut off.", cause),
      ),
    );
  // The end of a long output says what went wrong.
  const output = `${result.stdout}${result.stderr}`.slice(-100_000);
  if (result.code === 0) return output;
  const message = result.timedOut
    ? "The command that prepares the folder took longer than an hour, so it was stopped."
    : "The command that prepares the folder failed.";
  return yield* new RunnerError({ why: "prepareFailed", message, output });
});

/** Makes the run's repository in `top` and fills it. Gives the folder to work in. */
export const makeRunFolder = Effect.fn("combraton.folders.makeRunFolder")(
  function* (input: NewRunFolder, project: Place, head: string, top: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const run = yield* makeRepository(project, top);
    const { files, start, staged, env, copied } =
      input.from === null
        ? yield* beginNow(run, project, head)
        : yield* beginAt(run, project, input.from);
    yield* copyCommits(run, [files, start], head, env);
    yield* refuseNested(run, files);
    yield* putFiles(run, project, files, (yield* commitOf(run.top, `${files}^1`)) ?? head);
    yield* keepStart(run, start, staged);
    const folder = path.resolve(top, project.prefix);
    yield* fs.makeDirectory(folder, { recursive: true });
    const allowed = yield* copyIgnored(input.projectFolder, folder, input.copyFiles);
    const names = allowed.map((name) =>
      path.normalize(`${project.prefix}${name}`).replace(/\/$/, ""),
    );
    yield* keepCopied(run, [...new Set([...copied, ...names])]);
    return folder;
  },
  Effect.catchTags({
    PlatformError: (cause) =>
      Effect.fail(failed("The folder of the run could not be made.", cause)),
  }),
);
