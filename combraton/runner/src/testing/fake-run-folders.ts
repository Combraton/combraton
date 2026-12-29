import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Hash from "effect/Hash";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";

import { RunnerError } from "../errors.ts";
import { type Between, type FilePoint, type NewRunFolder, RunFolders } from "../folders.ts";
import { differencesOf, fileLines, filesOf, pictureOf } from "./fake-compare.ts";
import { filesAt, folderProblem, savePointOf } from "./file-points.ts";
import {
  changedNames,
  type Files,
  putFiles,
  readFolder,
  readKeptFiles,
  writeFolder,
} from "./folder-files.ts";

const lines = (sign: string, text: string | undefined) =>
  text === undefined ? [] : text.split("\n").map((line) => `${sign}${line}`);

const changeOf = (before: Files, after: Files) => (path: string) => {
  const how = !before.has(path) ? "added" : !after.has(path) ? "removed" : "changed";
  const patch = [...lines("-", before.get(path)), ...lines("+", after.get(path))].join("\n");
  return { path, how, patch } as const;
};

/** Made up: the command `false` fails, as in a shell, and every other one works. */
const prepare = Effect.fnUntraced(function* (command: string | null) {
  if (command !== "false") return command === null ? null : `${command}: done`;
  return yield* new RunnerError({
    why: "prepareFailed",
    message: "The command that prepares the folder failed.",
    output: "false: it did not work",
  });
});

/** Only a number made from the text, because our server saves the name of a state in its database. */
const stateOf = (files: Files) =>
  `${Hash.string(JSON.stringify([...files].toSorted(([one], [other]) => (one < other ? -1 : 1))))}`;

type Merge = Parameters<RunFolders["Service"]["mergeInto"]>[0];

const merge = Effect.fnUntraced(function* (start: Files, how: Merge) {
  const { folder, projectFolder, seen } = how;
  const [ours, theirs] = yield* Effect.all([readKeptFiles(projectFolder), readKeptFiles(folder)]);
  if (stateOf(theirs) !== seen) return { merged: false, why: "notSeen" } as const;
  const files = changedNames(start, theirs);
  const clash = files.filter(
    (name) => ours.get(name) !== start.get(name) && ours.get(name) !== theirs.get(name),
  );
  if (clash.length > 0) return { merged: false, why: "clash", clash } as const;
  yield* putFiles(projectFolder, files, theirs);
  return { merged: true, files, kept: null } as const;
});

const failWithFolder = (cause: PlatformError.PlatformError) => Effect.fail(folderProblem(cause));

/** Where each run started, by its folder. */
type Starts = Map<string, FilePoint>;

const create = Effect.fnUntraced(function* (parent: string, starts: Starts, input: NewRunFolder) {
  const { from, projectFolder, copyFiles } = input;
  const path = yield* Path.Path;
  const folder = path.join(parent, input.runId);
  const files = yield* from === null ? readKeptFiles(projectFolder) : filesAt(from);
  const allowed = [...(yield* readFolder(projectFolder))].filter(([name]) =>
    copyFiles.includes(name),
  );
  yield* writeFolder(folder, new Map([...files, ...allowed]));
  // A point of a normal chat belongs to no run, so the new run starts there.
  const start =
    from === null ? yield* savePointOf(parent, folder) : (starts.get(from.folder) ?? from);
  starts.set(folder, start);
  return { folder, prepareOutput: yield* prepare(input.prepareCommand) };
});

const restore = Effect.fnUntraced(function* (folder: string, to: FilePoint) {
  const before = yield* filesAt(to);
  const names = changedNames(before, yield* readKeptFiles(folder));
  yield* putFiles(folder, names, before);
  return names;
});

const startOf = Effect.fnUntraced(function* (starts: Starts, folder: string) {
  const start = starts.get(folder);
  if (start !== undefined) return yield* filesAt(start);
  return yield* new RunnerError({ why: "notFound", message: "This is no folder of a run." });
});

const changes = Effect.fnUntraced(function* (start: Files, folder: string) {
  const now = yield* readKeptFiles(folder);
  return { state: stateOf(now), files: changedNames(start, now).map(changeOf(start, now)) };
});

const since = Effect.fnUntraced(function* (folder: string, from: FilePoint) {
  const [before, now] = [yield* filesAt(from), yield* readKeptFiles(folder)];
  const names = changedNames(before, now);
  return {
    before: stateOf(before),
    after: stateOf(now),
    changed: names.filter((name) => before.has(name)),
    added: names.filter((name) => !before.has(name)),
  };
});

const listIgnored = Effect.fnUntraced(function* (folder: string) {
  return changedNames(yield* readKeptFiles(folder), yield* readFolder(folder));
});

/** Reads the files of two moments. `states` keeps those that got a name, as git keeps a tree. */
const readBoth = Effect.fnUntraced(function* (
  starts: Starts,
  states: Map<string, Files>,
  { folder, from, to }: Between,
) {
  const how = { folder, start: yield* startOf(starts, folder), states };
  const both = { before: yield* filesOf(from, how), now: yield* filesOf(to, how) };
  states.set(stateOf(both.now), both.now);
  return both;
});

/** The questions about two moments, for a way to read the files of both. */
const comparing = (
  read: (between: Between) => Effect.Effect<Record<"before" | "now", Files>, RunnerError>,
): Pick<RunFolders["Service"], "compare" | "linesOf" | "pictureOf" | "patchesBetween"> => ({
  compare: (between) =>
    Effect.map(read(between), ({ before, now }) => ({
      state: stateOf(now),
      files: differencesOf(before, now),
    })),
  linesOf: ({ path, ...between }) =>
    Effect.map(read(between), ({ before, now }) => fileLines(before, now, path)),
  pictureOf: (asked) => Effect.map(read(asked), (both) => pictureOf(both, asked)),
  patchesBetween: (between) =>
    Effect.map(read(between), ({ before, now }) =>
      changedNames(before, now).map(changeOf(before, now)),
    ),
});

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const context = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
  const parent = yield* fs.makeTempDirectoryScoped({ prefix: "run folders é " });
  const starts: Starts = new Map();
  const states = new Map<string, Files>();
  const run = <A>(
    work: Effect.Effect<
      A,
      RunnerError | PlatformError.PlatformError,
      FileSystem.FileSystem | Path.Path
    >,
  ) =>
    work.pipe(Effect.catchTags({ PlatformError: failWithFolder }), Effect.provideContext(context));

  return RunFolders.of({
    inspect: (folder) =>
      run(
        fs
          .exists(path.join(folder, ".git"))
          .pipe(Effect.map((isGit) => (isGit ? "ready" : "notGit"))),
      ),
    create: (input) => run(create(parent, starts, input)),
    save: (folder) => run(savePointOf(parent, folder)),
    restore: ({ folder, to }) => run(restore(folder, to)),
    changes: (folder) =>
      run(startOf(starts, folder).pipe(Effect.flatMap((start) => changes(start, folder)))),
    // Without git nobody knows what was committed.
    personsFiles: () => Effect.succeed([]),
    mergeRisks: () => Effect.succeed({ linesLost: [], filesLost: [], hasMovedOn: false }),
    since: ({ folder, from }) => run(since(folder, from)),
    ...comparing((between) => run(readBoth(starts, states, between))),
    mergeInto: (how) =>
      run(startOf(starts, how.folder).pipe(Effect.flatMap((start) => merge(start, how)))),
    // No merge here is ever cut off.
    mayBeMerged: () => Effect.succeed(false),
    ignoredFiles: (folder) => run(listIgnored(folder)),
    remove: (folder) => run(fs.remove(folder, { recursive: true, force: true })),
  });
});

/**
 * Run folders without git, for tests: real files in a temporary folder. It needs a `.git` in the
 * project only for `inspect`. A preparing command does not run, and the command `false` fails.
 */
export const layerFakeRunFolders = Layer.effect(RunFolders, make);
