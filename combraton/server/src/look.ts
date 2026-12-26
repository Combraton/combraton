// A run as it is at this moment: its events, and the files that are in its folder now.
import { type FolderChanges, type NumberedRunEvent, RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { fromRunner, notNow } from "./errors.ts";
import type { RunRecord } from "./records.ts";
import { eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";

/** What there is to say about a run now. `run.seen.now` names the files in `changes`. */
export interface Look {
  readonly run: RunRecord;
  readonly events: readonly NumberedRunEvent[];
  readonly changes: FolderChanges;
}

/** What a run changed: read in its folder now, or what was kept of it when that was removed. */
export const changesOf = Effect.fn("changesOf")(function* (run: RunRecord, folder: string) {
  if (run.folderRemoved === null) {
    return yield* (yield* RunFolders).changes(folder).pipe(Effect.catch(fromRunner));
  }
  const kept = yield* (yield* Store).keptChanges(run.runId);
  if (kept !== null) return kept;
  return yield* notNow(
    "The folder of this run is removed, and nobody could read before what it had changed.",
    "Look at its drawing, its chats and its receipt.",
  );
});

/** Reads a run and its folder anew, because somebody may have worked there since anybody looked. */
export const lookAt = Effect.fn("lookAt")(function* (run: RunRecord, folder: string) {
  const changes = yield* changesOf(run, folder);
  const look: Look = {
    run: { ...run, seen: { ...run.seen, now: changes.state } },
    events: yield* eventsOf(run),
    changes,
  };
  return look;
});
