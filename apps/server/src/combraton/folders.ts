import { type NewRunFolder, RunFolders, RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";
import * as Semaphore from "effect/Semaphore";
import * as SqlClient from "effect/sql/SqlClient";

import * as ServerConfig from "../config.ts";
import * as ProcessRunner from "../processRunner.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { changesBetween } from "./folderDifference.ts";
import { askGit, commitOf, failed, findPlace, gitNames, placeOf } from "./folderGit.ts";
import { makeRunFolder, prepareFolder } from "./folderCreate.ts";
import { mergeRun } from "./folderMerge.ts";
import { keepPoint, treeOfNow } from "./folderPoints.ts";
import { pinCommit, projectOf, runOf, unpinCommit } from "./folderRepository.ts";
import { restoreFolder } from "./folderRestore.ts";

const isRunId = (text: string) => /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(text);

/** Whether git ignores the whole folder, so that a run would find no file in it. */
const isIgnored = (folder: string) =>
  askGit({ cwd: folder, args: ["check-ignore", "--quiet", "."] }).pipe(
    Effect.map(({ exitCode }) => exitCode === 0),
  );

const inspect = Effect.fnUntraced(function* (projectFolder: string) {
  const place = yield* findPlace(projectFolder);
  if ("reason" in place) {
    if (
      /not a git repository|must be run in a work tree|cannot use bare repository/.test(
        place.reason,
      )
    )
      return "notGit";
    return yield* failed("Git refuses to work with this folder.", place.reason);
  }
  if (place.prefix !== "" && (yield* isIgnored(projectFolder))) return "notGit";
  return (yield* commitOf(place.top, "HEAD")) === null ? "noCommit" : "ready";
});

const ignoredFiles = Effect.fnUntraced(function* (folder: string) {
  yield* placeOf(folder);
  const kinds = ["--others", "--ignored", "--exclude-standard", "--directory"];
  const found = yield* gitNames({ cwd: folder, args: ["ls-files", ...kinds, "-z"] });
  // Git also lists a folder that is not ignored when everything in it is.
  const stdin = found.map((name) => `${name}\0`).join("");
  const { stdout } = yield* askGit({ cwd: folder, args: ["check-ignore", "-z", "--stdin"], stdin });
  const names = stdout.split("\0").filter((name) => name !== "");
  return names.map((name) => name.replace(/\/$/, "")).toSorted();
});

/** The folder that holds the folders of all runs, and nothing else. */
const findRunsFolder = Effect.gen(function* () {
  const { worktreesDir } = yield* ServerConfig.ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(worktreesDir, { recursive: true });
  const runs = path.join(yield* fs.realPath(worktreesDir), "combraton-runs");
  yield* fs.makeDirectory(runs, { recursive: true });
  return runs;
});

/** Finds the run whose folder this is. It refuses every path that is not ours to remove. */
const findRun = Effect.fnUntraced(function* (runs: string, folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const [runId = ""] = path.relative(runs, path.resolve(folder)).split(path.sep);
  const top = path.join(runs, runId);
  const refused = failed(`This is not the folder of a run, so it stays: ${folder}`);
  if (!path.isAbsolute(folder) || !isRunId(runId)) return yield* refused;
  const real = yield* fs.realPath(top).pipe(Effect.orElseSucceed(() => top));
  return real === top ? { runId, top } : yield* refused;
});

const refuseOpenRun = Effect.fnUntraced(function* (runId: string) {
  const sql = yield* SqlClient.SqlClient;
  const [last] = yield* sql<{ readonly type: string }>`
    SELECT json_extract(event, '$.type') AS type FROM run_events
    WHERE run_id = ${runId} ORDER BY number DESC LIMIT 1
  `.pipe(Effect.mapError((cause) => failed("The state of the run could not be read.", cause)));
  if (last === undefined || last.type === "finished" || last.type === "ended") return;
  const message = "This run is still open, so its folder stays.";
  return yield* new RunnerError({ why: "notNow", message });
});

const removeFolder = Effect.fnUntraced(function* (top: string) {
  const fs = yield* FileSystem.FileSystem;
  yield* fs
    .remove(top, { recursive: true, force: true })
    .pipe(Effect.mapError((cause) => failed("The folder could not be removed.", cause)));
});

const remove = Effect.fnUntraced(function* (runs: string, folder: string) {
  const { runId, top } = yield* findRun(runs, folder);
  yield* refuseOpenRun(runId);
  const project = yield* projectOf(top);
  yield* removeFolder(top);
  if (project !== null) yield* unpinCommit(project, runId);
});

const outputFile = "combraton-prepare-output";

/** The folder of a run that has one already, as after a restart of the server in between. */
const findReady = Effect.fnUntraced(function* (top: string, projectFolder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const project = yield* placeOf(projectFolder);
  const run = yield* runOf(top);
  if ((yield* projectOf(top)) !== project.top) {
    return yield* failed("Another project has a run with this name already.");
  }
  const output = fs.readFileString(path.join(run.gitDir, outputFile));
  const prepareOutput = yield* output.pipe(Effect.orElseSucceed(() => null));
  return { folder: path.resolve(top, project.prefix), prepareOutput };
});

const create = Effect.fnUntraced(function* (runs: string, input: NewRunFolder) {
  const { runId, projectFolder, prepareCommand } = input;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  if (!isRunId(runId)) return yield* failed(`This cannot be the name of a run: ${runId}`);
  const top = path.join(runs, runId);
  // Beside the folder and not in it: while it is there, nobody has worked in the folder yet.
  const unfinished = `${top}.unfinished`;
  if ((yield* fs.exists(top)) && !(yield* fs.exists(unfinished))) {
    return yield* findReady(top, projectFolder);
  }
  const project = yield* placeOf(projectFolder);
  const head = yield* commitOf(project.top, "HEAD");
  if (head === null) return yield* failed("This project has no commit yet. Make one first.");

  yield* fs.writeFileString(unfinished, "");
  yield* removeFolder(top);
  return yield* Effect.gen(function* () {
    yield* pinCommit(project, runId, head);
    const folder = yield* makeRunFolder(input, project, head, top);
    if (prepareCommand === null) return { folder, prepareOutput: null };
    const prepareOutput = yield* prepareFolder(folder, prepareCommand);
    yield* fs.writeFileString(path.join(top, ".git", outputFile), prepareOutput);
    return { folder, prepareOutput };
  }).pipe(
    // So that the next try starts from the person's files as they are then.
    Effect.onError(() =>
      Effect.andThen(Effect.ignore(removeFolder(top)), unpinCommit(project.top, runId)),
    ),
    Effect.ensuring(fs.remove(unfinished, { force: true }).pipe(Effect.ignore)),
  );
});

type Needs =
  | FileSystem.FileSystem
  | Path.Path
  | VcsProcess.VcsProcess
  | ProcessRunner.ProcessRunner
  | SqlClient.SqlClient;

const save = Effect.fnUntraced(function* (folder: string) {
  const place = yield* placeOf(folder);
  return { folder, ref: yield* keepPoint(place, yield* treeOfNow(place)) };
});

const changes = Effect.fnUntraced(function* (folder: string) {
  const run = yield* runOf(folder);
  return yield* changesBetween(run, run.start, yield* treeOfNow(run));
});

const make = Effect.gen(function* () {
  const context = yield* Effect.context<Needs>();
  const runs = yield* findRunsFolder;
  const cannotUse = (cause: unknown) => Effect.fail(failed("The folder could not be used.", cause));
  const run = <A>(work: Effect.Effect<A, RunnerError | PlatformError.PlatformError, Needs>) =>
    work.pipe(Effect.catchTags({ PlatformError: cannotUse }), Effect.provideContext(context));
  // Two merges at once would each see the person's files before the other one has written.
  const oneMerge = yield* Semaphore.make(1);

  return RunFolders.of({
    inspect: Effect.fn("RunFolders.inspect")(inspect, run),
    create: Effect.fn("RunFolders.create")((input) => create(runs, input), run),
    save: Effect.fn("RunFolders.save")(save, run),
    restore: Effect.fn("RunFolders.restore")(({ folder, to }) => restoreFolder(folder, to), run),
    changes: Effect.fn("RunFolders.changes")(changes, run),
    mergeInto: Effect.fn("RunFolders.mergeInto")(
      ({ folder, projectFolder }) => oneMerge.withPermits(1)(mergeRun(folder, projectFolder)),
      run,
    ),
    ignoredFiles: Effect.fn("RunFolders.ignoredFiles")(ignoredFiles, run),
    remove: Effect.fn("RunFolders.remove")((folder) => remove(runs, folder), run),
  });
});

/** The folders of the runs as small git repositories below the app's own folder for worktrees. */
export const layerRunFolders = Layer.effect(RunFolders, make).pipe(
  Layer.provide(Layer.mergeAll(VcsProcess.layer, ProcessRunner.layer)),
);
