// Puts the files of a folder back to what they were at a saved point.
import type { FilePoint } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { differenceOf, seenFrom } from "./folderDifference.ts";
import { failed, git, gitNames, ignoredOf, type Place } from "./folderGit.ts";
import { neverDownloaded, refuseLost, type SmallText } from "./folderLfs.ts";
import { lookAtDisk, seenOf } from "./folderLook.ts";
import { settleBefore } from "./folderNotes.ts";
import {
  countedIn,
  keepPoint,
  openPoint,
  ownPoints,
  scratchIndex,
  treeOfNow,
} from "./folderPoints.ts";
import { refuseInner, runOf } from "./folderRepository.ts";
import { checkOutInto, type NewerFiles, writeFiles } from "./folderWrite.ts";

/**
 * Which of these files were ignored at the point. An agent may have taken `.env` out of `.gitignore`
 * since: then git shows it as a new file, but it was there before, and must stay.
 */
const ignoredThen = Effect.fnUntraced(function* (
  place: Place,
  tree: string,
  env: NodeJS.ProcessEnv,
  paths: readonly string[],
) {
  if (paths.length === 0) return new Set<string>();
  const fs = yield* FileSystem.FileSystem;
  const rules = yield* fs
    .makeTempDirectoryScoped({ prefix: "combraton-rules-" })
    .pipe(Effect.mapError((cause) => failed("There is no room for temporary files.", cause)));
  const names = yield* gitNames({
    cwd: place.top,
    env,
    args: ["ls-tree", "-r", "-z", "--name-only", tree],
  });
  const isRules = (name: string) => name === ".gitignore" || name.endsWith("/.gitignore");
  yield* checkOutInto({ from: place, tree, env, paths: names.filter(isRules), into: rules });
  // Git asks the rules only about files that are not in the index, and a new index is empty.
  const elsewhere = { ...(yield* scratchIndex), GIT_DIR: place.gitDir, GIT_WORK_TREE: rules };
  return new Set(yield* ignoredOf(rules, paths, elsewhere));
}, Effect.scoped);

/** Which files are different at a point. Copied files and those ignored at the point stay as they are. */
const filesToRestore = Effect.fnUntraced(function* (
  run: Place,
  now: string,
  to: FilePoint,
  { commit, env }: { readonly commit: string; readonly env: NodeJS.ProcessEnv },
) {
  const all = (yield* differenceOf(run, now, commit, env)).filter(yield* countedIn(run));
  // A point that a chat of the app made holds only the folder it worked in.
  const inPoint = to.ref.startsWith(ownPoints)
    ? all
    : all.filter(({ path }) => path.startsWith(run.prefix));
  const extra = inPoint.filter((file) => file.to === null).map(({ path }) => path);
  const ignored = yield* ignoredThen(run, commit, env, extra);
  return inPoint.filter(({ path, to: file }) => file !== null || !ignored.has(path));
});

/** Makes a second point when a program saved files after the first one was made. */
const keepNewerFiles = Effect.fnUntraced(function* (run: Place, kept: string, newer: NewerFiles) {
  if (newer.length === 0) return;
  const index = yield* scratchIndex;
  yield* git({ cwd: run.top, env: index, args: ["read-tree", kept] });
  for (const { path, folder } of newer) {
    const env = { ...index, GIT_DIR: run.gitDir, GIT_WORK_TREE: folder };
    const args = ["update-index", "--add", "--replace", "--", path];
    // The program may still have the file open, and git fails when a file changes while it reads.
    yield* git({ cwd: folder, env, args }).pipe(Effect.retry({ times: 4 }));
  }
  const tree = yield* git({ cwd: run.top, env: index, args: ["write-tree"] });
  yield* keepPoint(run, tree.trim());
}, Effect.scoped);

/** Restores the folder of a run and gives the names of the files that were different. */
export const restoreFolder = Effect.fn("combraton.folders.restoreFolder")(function* (
  folder: string,
  to: FilePoint,
) {
  const path = yield* Path.Path;
  const run = yield* runOf(folder);
  yield* settleBefore(run, run);
  const point = yield* openPoint(to, run);
  const now = yield* treeOfNow(run);
  yield* refuseInner(run, now);
  const files = yield* filesToRestore(run, now, to, point);
  if (files.length === 0) return [];
  const onDisk = yield* lookAtDisk(run.top, files);
  // A file may be ignored only since the point. It is written over, so it must be kept too.
  const also = files
    .filter((file) => file.from === null && onDisk.get(file.path)?.kind === "file")
    .map((file) => file.path);
  const kept = yield* treeOfNow(run, { also });
  // Whoever restores the wrong point can still get everything back from here.
  yield* keepPoint(run, kept);
  const look = Effect.gen(function* () {
    const again = yield* lookAtDisk(run.top, files);
    const blocked = files.filter((file) => again.get(file.path)?.kind === "blocked");
    // What the files were before the point was made: whatever is different later is newer than it.
    return { clash: blocked.map((file) => file.path), seen: seenOf(onDisk) };
  });
  const known = yield* neverDownloaded(run);
  const checkSmall = (small: readonly SmallText[]) => refuseLost(run, known, small);
  const from = { from: run, tree: point.commit, env: point.env, checkSmall };
  const keepNewer = (newer: NewerFiles) => keepNewerFiles(run, kept, newer);
  const home = path.dirname(run.top);
  const { inTheWay } = yield* writeFiles({ home, ...from, to: run, files, look, keepNewer });
  const names = (paths: readonly string[]) => paths.map((name) => seenFrom(run, name));
  if (inTheWay.length === 0) return names(files.map((file) => file.path));
  return yield* failed(
    `Nothing was restored, because something is in the way at: ${names(inTheWay).join(", ")}`,
  );
});
