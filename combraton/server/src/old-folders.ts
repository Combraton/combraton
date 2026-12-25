// The folders that runs left behind, for the person to remove. Nothing here removes one.
import type { FolderHolds, OldFolders } from "@combraton/drawing/views";
import type { FolderChanges } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { sizeOf } from "./folder-size.ts";
import { changesOf } from "./look.ts";
import type { RunRecord } from "./records.ts";
import { Store } from "./store.ts";

/** Whether nothing of a piece of work goes on any more, so that its folders may go. */
export const isWorkOver = (runs: readonly RunRecord[]) =>
  runs.every(({ endedAt, seen }) => endedAt !== null && !seen.merging);

/** Whether the folder has work that is in none of the files that a merge takes. */
const hasMore = ({ holdsMore, submodulesChanged = [] }: FolderChanges) =>
  holdsMore === true || submodulesChanged.length > 0;

const holdsOf = (run: RunRecord, changes: FolderChanges | null): FolderHolds => {
  if (run.folderRemoved !== null) return "rest";
  if (changes === null) return "unknown";
  if (changes.files.length === 0) return hasMore(changes) ? "unknown" : "nothing";
  if (run.mergedAt === null) return "changes";
  // Runs that were merged before anybody kept the name of their files do not have it.
  if (run.seen.now === null) return "unknown";
  if (run.seen.now !== changes.state) return "changedSince";
  return hasMore(changes) ? "unknown" : "merged";
};

/**
 * The name of what a folder holds, for the list and the click: also a stash, or a change in one more
 * submodule, makes it another one.
 */
export const nameOf = (changes: FolderChanges | null): string => {
  if (changes === null) return "";
  const { state, holdsMore, submodulesChanged = [] } = changes;
  return [state, ...(holdsMore ? ["more"] : []), ...submodulesChanged].join(" and ");
};

/** All that belongs to a run is in a folder with its id, and what it worked in can be deeper. */
export const homeOf = (runId: string, folder: string) => `${folder.split(runId)[0]}${runId}`;

const folderOf = Effect.fnUntraced(function* (run: RunRecord) {
  const { runId, path, folder, folderRemoved } = run;
  if (folder === null || folderRemoved === "done") return [];
  const home = homeOf(runId, folder);
  const fs = yield* FileSystem.FileSystem;
  if (!(yield* fs.exists(home).pipe(Effect.orElseSucceed(() => false)))) return [];
  // The reason is in the log already.
  const changes = yield* changesOf(run, folder).pipe(Effect.orElseSucceed(() => null));
  const bytes = yield* sizeOf(home);
  return [{ runId, path, holds: holdsOf(run, changes), state: nameOf(changes), bytes }];
});

/** Each piece of work that is over and has folders left, the one that ended last first. */
export const listOldFolders = Effect.fn("listOldFolders")(function* () {
  const store = yield* Store;
  const all = yield* store.runs;
  const found = yield* Effect.forEach(
    yield* store.works,
    Effect.fnUntraced(function* ({ workId, title }) {
      const runs = all.filter((run) => run.workId === workId);
      if (!isWorkOver(runs)) return [];
      const folders = (yield* Effect.forEach(runs, folderOf)).flat();
      const endedAt = runs.map((run) => run.endedAt ?? "").reduce((a, b) => (a > b ? a : b), "");
      const old: OldFolders = { workId, title, endedAt, folders };
      return folders.length === 0 ? [] : [old];
    }),
    { concurrency: 4 },
  );
  const works = found.flat().toSorted((one, other) => (one.endedAt < other.endedAt ? 1 : -1));
  return { works };
});

/**
 * Whether a removal that failed or was cut off left the folder as it was. It gets the name "removed"
 * first. What is at its old place after that was written there later, and is not the work of the run.
 */
export const isStillWhole = Effect.fn("isStillWhole")(
  function* (runId: string, folder: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    if (yield* fs.exists(path.join(homeOf(runId, folder), "removed"))) return false;
    return yield* fs.exists(folder);
  },
  Effect.orElseSucceed(() => false),
);

/**
 * Takes back the mark of a removal that began and never touched the folder, because the app was ended
 * right then.
 */
export const unmarkWholeFolders = Effect.fn("unmarkWholeFolders")(function* () {
  const store = yield* Store;
  const begun = (yield* store.runs).filter(({ folderRemoved }) => folderRemoved === "begun");
  for (const { runId, folder } of begun) {
    if (folder === null || !(yield* isStillWhole(runId, folder))) continue;
    yield* store.changeRun(runId, (run) => ({ ...run, folderRemoved: null }));
  }
});
