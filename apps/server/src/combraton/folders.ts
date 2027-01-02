import {
  type CommandEnvironment,
  type NewRunFolder,
  RunFolders,
  RunnerError,
} from "@combraton/runner";
import * as KeyedLock from "@combraton-base/shared/KeyedLock";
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
import { layerCommandEnvironment } from "./commandEnvironment.ts";
import { makeComparing } from "./folderCompare.ts";
import { changesBetween } from "./folderDifference.ts";
import { commitOf, failed, gitNames, ignoredOf, placeOf } from "./folderGit.ts";
import { makeRunFolder, prepareFolder } from "./folderCreate.ts";
import { inspect } from "./folderInspect.ts";
import { unlinkLargeFiles } from "./folderLfs.ts";
import { mergeRun } from "./folderMerge.ts";
import { besideFiles } from "./folderMore.ts";
import { mayBeMerged, settleAll, settleRun, workPrefix } from "./folderNotes.ts";
import { countedIn, keepPoint, treeOfNow } from "./folderPoints.ts";
import { moveAway, removeFolder, removeRun } from "./folderRemove.ts";
import {
  pinCommit,
  projectOf,
  refuseInner,
  runOf,
  startOf,
  unpinCommit,
} from "./folderRepository.ts";
import { restoreFolder } from "./folderRestore.ts";
import { mergeRisks } from "./folderRisks.ts";
import { filesSince, personsFiles } from "./folderSince.ts";
import { acceptPrepared, submodulesSeen } from "./folderSubmodules.ts";

const isRunId = (text: string) => /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(text);

const ignoredFiles = Effect.fnUntraced(function* (folder: string) {
  yield* placeOf(folder);
  const kinds = ["--others", "--ignored", "--exclude-standard", "--directory"];
  const found = yield* gitNames({ cwd: folder, args: ["ls-files", ...kinds, "-z"] });
  // Git also lists a folder that is not ignored when everything in it is.
  const names = yield* ignoredOf(folder, found);
  return names
    .filter((name) => !name.startsWith(workPrefix))
    .map((name) => name.replace(/\/$/, ""))
    .toSorted();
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

/**
 * All that belongs to a run is in `home`, and its repository is in `top`, one level deeper. When a
 * folder of a chat is missing, the app makes a worktree there, but only for a path of two levels
 * below its worktrees folder. An agent could push from such a worktree.
 */
const placesOf = (path: Path.Path, runs: string, runId: string) => {
  const home = path.join(runs, runId);
  return { home, top: path.join(home, "files"), unfinished: path.join(home, "unfinished") };
};

/** A disk may take `Run-1` and `run-1` for the same folder. They are not the same run. */
const isOtherRun = Effect.fnUntraced(function* (runs: string, runId: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const isThere = yield* fs.exists(path.join(runs, runId));
  return isThere && !(yield* fs.readDirectory(runs)).includes(runId);
});

/** Finds the run whose folder this is. It refuses every path that is not ours to remove. */
const findRun = Effect.fnUntraced(function* (runs: string, folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const [runId = "", inner] = path.relative(runs, path.resolve(folder)).split(path.sep);
  const { home, top } = placesOf(path, runs, runId);
  const refused = failed(`This is not the folder of a run, so it stays: ${folder}`);
  const isOurs = path.isAbsolute(folder) && isRunId(runId) && inner === path.basename(top);
  if (!isOurs) return yield* refused;
  const isLinked = (place: string) =>
    fs.realPath(place).pipe(
      Effect.map((real) => real !== place),
      Effect.orElseSucceed(() => false),
    );
  if ((yield* isLinked(home)) || (yield* isLinked(top))) return yield* refused;
  if (yield* isOtherRun(runs, runId)) return yield* refused;
  return { runId, home, top };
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

const remove = Effect.fnUntraced(function* (runs: string, folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const { runId, home, top } = yield* findRun(runs, folder);
  yield* refuseOpenRun(runId);
  const left = yield* settleRun(home, "remove");
  if (left !== null) return yield* failed(left.sentence);
  const project = yield* projectOf(top);
  if (project === null && (yield* fs.exists(top).pipe(Effect.orElseSucceed(() => false)))) {
    yield* Effect.logWarning("The folder of a run does not say its project", { runId });
  }
  const away = yield* moveAway(home, top);
  // From here on nothing can start from this folder again, also when a part of it stays.
  if (project !== null) yield* unpinCommit(project, runId);
  yield* removeRun(home, away);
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

const create = Effect.fnUntraced(function* (
  runs: string,
  input: NewRunFolder,
  betweenMerges: Semaphore.Semaphore,
) {
  const { runId, projectFolder, prepareCommand } = input;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  if (!isRunId(runId) || (yield* isOtherRun(runs, runId))) {
    return yield* failed(`This cannot be the name of a run: ${runId}`);
  }
  // While `unfinished` is there, nobody has worked in the folder yet.
  const { home, top, unfinished } = placesOf(path, runs, runId);
  if ((yield* fs.exists(top)) && !(yield* fs.exists(unfinished))) {
    return yield* findReady(top, projectFolder);
  }
  const project = yield* placeOf(projectFolder);
  const head = yield* commitOf(project.top, "HEAD");
  if (head === null) return yield* failed("This project has no commit yet. Make one first.");

  yield* fs.makeDirectory(home, { recursive: true });
  yield* fs.writeFileString(unfinished, "");
  yield* removeFolder(top);
  return yield* Effect.gen(function* () {
    yield* pinCommit(project, runId, head);
    // In the middle of a merge, the person's files are half old and half new.
    const { folder, refuseLinks } = yield* betweenMerges.withPermits(1)(
      makeRunFolder(input, project, head, top),
    );
    if (prepareCommand === null) return { folder, prepareOutput: null };
    const prepareOutput = yield* prepareFolder(folder, prepareCommand);
    yield* refuseLinks;
    yield* acceptPrepared(top);
    yield* fs.writeFileString(path.join(top, ".git", outputFile), prepareOutput);
    return { folder, prepareOutput };
  }).pipe(
    // So that the next try starts from the person's files as they are then. When removing fails,
    // `unfinished` stays, and the next try removes the rest.
    Effect.onError(() =>
      removeRun(home, top).pipe(Effect.ignore, Effect.andThen(unpinCommit(project.top, runId))),
    ),
    Effect.tap(() => fs.remove(unfinished, { force: true })),
  );
});

type Needs =
  | CommandEnvironment
  | FileSystem.FileSystem
  | Path.Path
  | VcsProcess.VcsProcess
  | ProcessRunner.ProcessRunner
  | SqlClient.SqlClient;

const save = Effect.fnUntraced(function* (folder: string) {
  const place = yield* placeOf(folder);
  const tree = yield* treeOfNow(place);
  // An agent's own checkout can link large files to those of the person.
  if ((yield* startOf(place)) !== null) yield* unlinkLargeFiles(place.objects);
  yield* refuseInner(place, tree);
  return { folder, ref: yield* keepPoint(place, tree) };
});

const changes = Effect.fnUntraced(function* (folder: string) {
  const run = yield* runOf(folder);
  const state = yield* treeOfNow(run);
  const files = yield* changesBetween(run, run.start, state, yield* countedIn(run));
  return { state, files, ...(yield* besideFiles(run)) };
});

const make = Effect.gen(function* () {
  const context = yield* Effect.context<Needs>();
  const runs = yield* findRunsFolder;
  const cannotUse = (cause: unknown) => Effect.fail(failed("The folder could not be used.", cause));
  const run = <A>(work: Effect.Effect<A, RunnerError | PlatformError.PlatformError, Needs>) =>
    work.pipe(Effect.catchTags({ PlatformError: cannotUse }), Effect.provideContext(context));
  // Two merges at once would each see the person's files before the other one has written.
  const oneMerge = yield* Semaphore.make(1);
  const oneCreate = yield* KeyedLock.make<string>();
  const comparing = yield* makeComparing;
  yield* run(settleAll(runs)).pipe(Effect.ignore({ log: true }));

  return RunFolders.of({
    inspect: Effect.fn("RunFolders.inspect")(inspect, run),
    create: Effect.fn("RunFolders.create")(
      (input) => oneCreate.withLock(input.runId.toLowerCase(), create(runs, input, oneMerge)),
      run,
    ),
    save: Effect.fn("RunFolders.save")(save, run),
    restore: Effect.fn("RunFolders.restore")(
      ({ folder, to }) => oneMerge.withPermits(1)(restoreFolder(folder, to)),
      run,
    ),
    changes: Effect.fn("RunFolders.changes")(changes, run),
    personsFiles: Effect.fn("RunFolders.personsFiles")(personsFiles, run),
    submodules: Effect.fn("RunFolders.submodules")(submodulesSeen, run),
    since: Effect.fn("RunFolders.since")(filesSince, run),
    compare: Effect.fn("RunFolders.compare")(comparing.compare, run),
    linesOf: Effect.fn("RunFolders.linesOf")(comparing.linesOf, run),
    pictureOf: Effect.fn("RunFolders.pictureOf")(comparing.pictureOf, run),
    patchesBetween: Effect.fn("RunFolders.patchesBetween")(comparing.patchesBetween, run),
    mergeRisks: Effect.fn("RunFolders.mergeRisks")(mergeRisks, run),
    mergeInto: Effect.fn("RunFolders.mergeInto")(
      (merge) => oneMerge.withPermits(1)(mergeRun(merge)),
      run,
    ),
    mayBeMerged: Effect.fn("RunFolders.mayBeMerged")(
      (folder) => findRun(runs, folder).pipe(Effect.flatMap(({ home }) => mayBeMerged(home))),
      run,
    ),
    ignoredFiles: Effect.fn("RunFolders.ignoredFiles")(ignoredFiles, run),
    remove: Effect.fn("RunFolders.remove")(
      (folder) => oneMerge.withPermits(1)(remove(runs, folder)),
      run,
    ),
  });
});

/** The folders of the runs as small git repositories below the app's own folder for worktrees. */
export const layerRunFolders = Layer.effect(RunFolders, make).pipe(
  Layer.provide(Layer.mergeAll(VcsProcess.layer, ProcessRunner.layer, layerCommandEnvironment)),
);
