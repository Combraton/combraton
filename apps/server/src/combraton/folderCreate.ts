// Makes the folder of a run and puts the person's files, or those of a saved point, into it.
import {
  asOneLine,
  CommandEnvironment,
  type FilePoint,
  type NewRunFolder,
  RunnerError,
} from "@combraton/runner";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as ProcessRunner from "../processRunner.ts";
import { indexDifference } from "./folderDifference.ts";
import { copyIgnored } from "./folderCopy.ts";
import { askGit, cannotWrite, commitOf, failed, git, objectsIn, type Place } from "./folderGit.ts";
import {
  copyLargeFiles,
  keepNeverDownloaded,
  neverDownloaded,
  refuseWithoutLfs,
  unlinkLargeFiles,
} from "./folderLfs.ts";
import { linksIn, refuseCommittedLinks, refuseLinksOut } from "./folderLinks.ts";
import { commitTree, copiedInto, keepCopied, openPoint, treeOfNow } from "./folderPoints.ts";
import {
  copyCommits,
  keepStart,
  makeRepository,
  runOf,
  stagedAtStart,
} from "./folderRepository.ts";
import { copySubmodules, findSubmodules } from "./folderSubmodules.ts";

/** The files a new folder gets, where its run starts, and what was staged then. */
interface Beginning {
  readonly files: string;
  readonly start: string;
  readonly staged: readonly string[];
  readonly env: NodeJS.ProcessEnv;
  /** What the first path of this run got as copies. */
  readonly copied: readonly string[];
  /** The large files that the first path had only as small texts. `null` without a first path. */
  readonly known: ReadonlySet<string> | null;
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
  return { files: start, start, staged, env, copied: [], known: null } satisfies Beginning;
});

const beginAt = Effect.fnUntraced(function* (run: Place, project: Place, point: FilePoint) {
  const { source, commit, env } = yield* openPoint(point, run);
  const first = yield* runOf(source.top).pipe(Effect.orElseSucceed(() => null));
  // A point of a normal chat belongs to no run, so the new run starts there.
  if (first !== null) {
    yield* copyLargeFiles(first, run, project);
    const copied = yield* copiedInto(first);
    const [staged, known] = [yield* stagedAtStart(first), yield* neverDownloaded(first)];
    return { files: commit, start: first.start, staged, env, copied, known };
  }
  const staged = yield* readStaged(run, project, commit);
  return { files: commit, start: commit, staged, env, copied: [], known: null } satisfies Beginning;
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
  yield* unlinkLargeFiles(run.objects);
  yield* git({ ...call, args: ["read-tree", "-m", "HEAD"] });
});

const prepareFailed = (output: string, why = "failed") => {
  const message = `The command that prepares the folder ${why}.`;
  return new RunnerError({ why: "prepareFailed", message, output });
};

/** Runs the command that prepares a folder, for example an install, and gives what it printed. */
export const prepareFolder = Effect.fn("combraton.folders.prepareFolder")(function* (
  folder: string,
  command: string,
) {
  const runner = yield* ProcessRunner.ProcessRunner;
  const isWindows = yield* HostProcess.isWindows;
  const read = isWindows ? asOneLine(command) : { line: `exec </dev/null\n${command}` };
  if ("whyNot" in read) return yield* prepareFailed(read.whyNot);
  const result = yield* runner
    .run({
      command: isWindows ? "cmd.exe" : "/bin/sh",
      // Nobody can answer a question. The server does not write an empty answer itself, because
      // that fails when the command is over by then. Only Windows has no way to say it here.
      args: [read.line],
      ...(isWindows ? { stdin: "" } : {}),
      shell: true,
      cwd: folder,
      env: yield* (yield* CommandEnvironment).current,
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
  const why = result.timedOut ? "took longer than an hour, so it was stopped" : "failed";
  return yield* prepareFailed(output, why);
});

/**
 * Makes the run's repository in `top` and fills it. Gives the folder to work in, and the last look at
 * its links once more, for after the command that prepares it.
 */
export const makeRunFolder = Effect.fn("combraton.folders.makeRunFolder")(
  function* (input: NewRunFolder, project: Place, head: string, top: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    yield* refuseWithoutLfs(project);
    const run = yield* makeRepository(project, top);
    const { files, start, staged, env, copied, known } =
      input.from === null
        ? yield* beginNow(run, project, head)
        : yield* beginAt(run, project, input.from);
    yield* copyCommits(run, [files, start], head, env);
    const commit = (yield* commitOf(run.top, `${files}^1`)) ?? head;
    const submodules = yield* findSubmodules(run, start, commit);
    yield* putFiles(run, project, files, commit);
    yield* keepNeverDownloaded(run, known);
    yield* keepStart(run, start, staged);
    const [links, committed] = [yield* linksIn(run, files), yield* linksIn(run, commit)];
    // The names in a refusal are as the person sees them from their folder.
    const place = { ...run, prefix: project.prefix };
    // Before anything is copied, because a copy must not go through such a link either.
    const names = [...links.keys()];
    yield* refuseLinksOut(place, names, committed);
    yield* refuseCommittedLinks(place, links, committed);
    const folder = path.resolve(top, project.prefix);
    yield* fs.makeDirectory(folder, { recursive: true });
    const inside = yield* copySubmodules(project, run, submodules);
    // What to do about a committed link is right for every link in a submodule.
    const insideCommitted = new Map([...committed, ...inside.map((link) => [link, ""] as const)]);
    const ignored = yield* copyIgnored(project, run, input.copyFiles);
    // A link that led nowhere can lead somewhere after files were added.
    const refuseLinks = refuseLinksOut(place, [...names, ...inside], insideCommitted).pipe(
      Effect.andThen(refuseLinksOut(place, ignored.links, committed, true)),
    );
    yield* refuseLinks;
    const paths = submodules.map((submodule) => submodule.path);
    yield* keepCopied(run, [...new Set([...copied, ...ignored.copied, ...paths])]);
    return { folder, refuseLinks };
  },
  Effect.catchTags({
    PlatformError: (cause) =>
      Effect.fail(failed("The folder of the run could not be made.", cause)),
  }),
);
