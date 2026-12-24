// Puts the files of a folder back to what they were at a saved point.
import type { FilePoint } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { differenceOf, seenFrom } from "./folderDifference.ts";
import { askGit, failed, gitNames, type Place, placeOf } from "./folderGit.ts";
import { keepPoint, openPoint, ownPoints, scratchIndex, treeOfNow } from "./folderPoints.ts";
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
  const found = yield* askGit({
    cwd: rules,
    env: { ...(yield* scratchIndex), GIT_DIR: place.gitDir, GIT_WORK_TREE: rules },
    args: ["check-ignore", "--no-index", "-z", "--stdin"],
    stdin: paths.map((path) => `${path}\0`).join(""),
  });
  // Git ends with 1 when none is ignored, and with more when it could not tell.
  if (found.exitCode <= 1) return new Set(found.stdout.split("\0"));
  return yield* failed("Git could not say which files are ignored.", found.stderr);
}, Effect.scoped);

/** Restores a folder and gives the names of the files that were different. */
export const restoreFolder = Effect.fn("combraton.folders.restoreFolder")(function* (
  folder: string,
  to: FilePoint,
) {
  const place = yield* placeOf(folder);
  const { commit, env } = yield* openPoint(to, place);
  const now = yield* treeOfNow(place);
  const all = yield* differenceOf(place, now, commit, env);
  // A point that a chat of the app made holds only the folder it worked in.
  const inPoint = to.ref.startsWith(ownPoints)
    ? all
    : all.filter(({ path }) => path.startsWith(place.prefix));
  const extra = inPoint.filter((file) => file.to === null).map(({ path }) => path);
  const ignored = yield* ignoredThen(place, commit, env, extra);
  const files = inPoint.filter(({ path, to }) => to !== null || !ignored.has(path));
  if (files.length === 0) return [];
  // Whoever restores the wrong folder can still get everything back from here.
  yield* keepPoint(place, now);
  yield* writeFiles({ from: place, tree: commit, env, to: place, files });
  return files.map(({ path }) => seenFrom(place, path));
});
