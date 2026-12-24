// Puts the files of a folder back to what they were at a saved point.
import type { FilePoint } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { differenceOf, seenFrom } from "./folderDifference.ts";
import { failed, gitNames, ignoredOf, type Place } from "./folderGit.ts";
import { lookAtDisk, seenOf } from "./folderLook.ts";
import { settleBefore } from "./folderNotes.ts";
import {
  copiedInto,
  keepPoint,
  openPoint,
  ownPoints,
  scratchIndex,
  treeOfNow,
} from "./folderPoints.ts";
import { refuseInner, runOf } from "./folderRepository.ts";
import { checkOutInto, writeFiles } from "./folderWrite.ts";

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
  const copied = yield* copiedInto(run);
  const isCopied = (path: string) =>
    copied.some((name) => path === name || path.startsWith(`${name}/`));
  const all = (yield* differenceOf(run, now, commit, env)).filter(({ path }) => !isCopied(path));
  // A point that a chat of the app made holds only the folder it worked in.
  const inPoint = to.ref.startsWith(ownPoints)
    ? all
    : all.filter(({ path }) => path.startsWith(run.prefix));
  const extra = inPoint.filter((file) => file.to === null).map(({ path }) => path);
  const ignored = yield* ignoredThen(run, commit, env, extra);
  return inPoint.filter(({ path, to: file }) => file !== null || !ignored.has(path));
});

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
  const kept = also.length === 0 ? now : yield* treeOfNow(run, { also });
  // Whoever restores the wrong point can still get everything back from here.
  yield* keepPoint(run, kept);
  const look = Effect.gen(function* () {
    const again = yield* lookAtDisk(run.top, files);
    const changed = yield* differenceOf(run, kept, yield* treeOfNow(run, { also }));
    const blocked = files.filter((file) => again.get(file.path)?.kind === "blocked");
    return { clash: [...blocked, ...changed].map((file) => file.path), seen: seenOf(again) };
  });
  const home = path.dirname(run.top);
  const what = { home, from: run, tree: point.commit, env: point.env, to: run, files, look };
  const inTheWay = yield* writeFiles(what);
  const names = (paths: readonly string[]) => paths.map((name) => seenFrom(run, name));
  if (inTheWay.length === 0) return names(files.map((file) => file.path));
  return yield* failed(
    `Nothing was restored, because these files are in the way or changed just now: ${names(inTheWay).join(", ")}`,
  );
});
