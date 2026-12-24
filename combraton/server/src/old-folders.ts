// The folders that runs left behind, for the person to remove. Nothing here removes one.
import type { FolderHolds, OldFolders } from "@combraton/drawing/views";
import type { FolderChanges } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { sizeOf } from "./folder-size.ts";
import { changesOf } from "./look.ts";
import type { RunRecord } from "./records.ts";
import { Store } from "./store.ts";

/** Whether nothing of a piece of work goes on any more, so that its folders may go. */
export const isWorkOver = (runs: readonly RunRecord[]) =>
  runs.every(({ endedAt, seen }) => endedAt !== null && !seen.merging);

const holdsOf = (run: RunRecord, changes: FolderChanges | null): FolderHolds => {
  if (run.folderRemoved !== null) return "rest";
  if (changes === null) return "unknown";
  if (changes.files.length === 0) return "nothing";
  if (run.mergedAt === null) return "changes";
  // Runs that were merged before anybody kept the name of their files do not have it.
  if (run.seen.now === null) return "unknown";
  return run.seen.now === changes.state ? "merged" : "changedSince";
};

// All that belongs to a run is in a folder with its id, and what it worked in can be deeper.
const homeOf = (runId: string, folder: string) => `${folder.split(runId)[0]}${runId}`;

const folderOf = Effect.fnUntraced(function* (run: RunRecord) {
  const { runId, path, folder, folderRemoved } = run;
  if (folder === null || folderRemoved === "done") return [];
  const home = homeOf(runId, folder);
  const fs = yield* FileSystem.FileSystem;
  if (!(yield* fs.exists(home).pipe(Effect.orElseSucceed(() => false)))) return [];
  // The reason is in the log already.
  const changes = yield* changesOf(run, folder).pipe(Effect.orElseSucceed(() => null));
  const bytes = yield* sizeOf(home);
  return [{ runId, path, holds: holdsOf(run, changes), state: changes?.state ?? "", bytes }];
});

/** Each piece of work of a project that is over and has folders left, the one that ended last first. */
export const oldFoldersOf = Effect.fn("oldFoldersOf")(function* (projectId: string) {
  const store = yield* Store;
  const all = yield* store.runs;
  const works = (yield* store.works).filter((work) => work.projectId === projectId);
  const found = yield* Effect.forEach(
    works,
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
  return found.flat().toSorted((one, other) => (one.endedAt < other.endedAt ? 1 : -1));
});
