// What a command did to the files of a run, by name only.
import type { FilePoint, FilesSince } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { differenceOf, seenFrom } from "./folderDifference.ts";
import { commitOf, git } from "./folderGit.ts";
import { countedIn, openPoint, treeOfNow } from "./folderPoints.ts";
import { refuseInner, runOf } from "./folderRepository.ts";

/**
 * What the person had changed and not committed when the run began. The first commit of a run holds
 * their files as they were, and stands on their own last commit.
 */
export const personsFiles = Effect.fn("combraton.folders.personsFiles")(function* (folder: string) {
  const run = yield* runOf(folder);
  const committed = yield* commitOf(run.top, `${run.start}^1`);
  if (committed === null) return [];
  const files = yield* differenceOf(run, committed, run.start);
  return files.map(({ path }) => seenFrom(run, path));
});

/** The files of a run that are others than at a point, and the names of both moments. */
export const filesSince = Effect.fn("combraton.folders.filesSince")(function* (what: {
  readonly folder: string;
  readonly from: FilePoint;
}) {
  const run = yield* runOf(what.folder);
  const { commit, env } = yield* openPoint(what.from, run);
  const before = (yield* git({
    cwd: run.top,
    env,
    args: ["rev-parse", `${commit}^{tree}`],
  })).trim();
  const after = yield* treeOfNow(run);
  // The name of the files says nothing about those in a repository inside.
  yield* refuseInner(run, after);
  const files = (yield* differenceOf(run, before, after, env)).filter(yield* countedIn(run));
  const names = (some: typeof files) => some.map(({ path }) => seenFrom(run, path));
  const since: FilesSince = {
    before,
    after,
    changed: names(files.filter(({ from }) => from !== null)),
    added: names(files.filter(({ from }) => from === null)),
  };
  return since;
});
