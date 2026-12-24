// A run as it is at this moment: its events, and the files that are in its folder now.
import { type FolderChanges, type NumberedRunEvent, RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { fromRunner } from "./errors.ts";
import type { RunRecord } from "./records.ts";
import { eventsOf } from "./run-past.ts";

/** What there is to say about a run now. `run.seen.now` names the files in `changes`. */
export interface Look {
  readonly run: RunRecord;
  readonly events: readonly NumberedRunEvent[];
  readonly changes: FolderChanges;
}

/** Reads a run and its folder anew, because somebody may have worked there since anybody looked. */
export const lookAt = Effect.fn("lookAt")(function* (run: RunRecord, folder: string) {
  const changes = yield* (yield* RunFolders).changes(folder).pipe(Effect.catch(fromRunner));
  const look: Look = {
    run: { ...run, seen: { ...run.seen, now: changes.state } },
    events: yield* eventsOf(run),
    changes,
  };
  return look;
});
