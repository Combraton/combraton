// The files that a run changed until now, and which of its steps changed which of them.
import { isInLfs, linesChanged } from "@combraton/drawing";
import type { FileChange, RunPlace } from "@combraton/drawing/views";
import type { FileDifference, Moment, NumberedRunEvent } from "@combraton/runner";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";

import { fromRunner } from "./errors.ts";
import { changedBetween, type Claim } from "./file-history.ts";
import { type FileWork, fileWorks } from "./file-works.ts";
import { changesOf } from "./look.ts";
import { Projects } from "./projects.ts";
import { folderNow, type RunRecord } from "./records.ts";
import { RunLooks } from "./run-looks.ts";
import { timesOf, type WrittenAt } from "./written-at.ts";

/** Where the files of a run are for the person. */
export const placeOfRun = Effect.fn("placeOfRun")(function* (run: RunRecord) {
  if (run.mergedAt === null) {
    const kind = run.folderRemoved === null ? "copy" : "removed";
    const place: RunPlace = { kind, folder: folderNow(run) };
    return place;
  }
  // The project can be in another folder by now than when the run began.
  const folder = yield* (yield* Projects).folderOf(run.plan.projectId);
  const place: RunPlace = { kind: "project", folder };
  return place;
});

/** All that is different from the start of a run. */
export interface RunChanges {
  readonly files: readonly FileDifference[];
  /** The folder in which these files are now and what git calls them, or `null` without a folder. */
  readonly now: { readonly folder: string; readonly moment: Moment } | null;
  /** When the files were written last. */
  readonly times: Effect.Effect<WrittenAt>;
  /** What was kept of a removed folder, with the lines. */
  readonly kept: readonly FileChange[];
  readonly works: readonly FileWork[];
}

const withoutLines = ({ path, how, patch }: FileChange): FileDifference => {
  if (patch !== null && isInLfs(patch)) {
    return { path, how, added: null, removed: null, inLfs: true };
  }
  // A patch without a line is of an empty file, or of one with another mode.
  const lines = patch === null ? { added: null, removed: null } : linesChanged(patch);
  return { path, how, ...(lines ?? { added: 0, removed: 0 }) };
};

/**
 * The files of a run as they are now, or as they were when its folder was removed. Until the scope
 * closes, git can read all of them.
 */
export const changesNow = Effect.fn("changesNow")(function* (
  run: RunRecord,
  events: readonly NumberedRunEvent[],
) {
  const { runId, folder } = run;
  const { works, readsFrom } = fileWorks(run, events);
  const times = Effect.succeed<WrittenAt>(new Map());
  const nothing: RunChanges = { files: [], now: null, times, kept: [], works };
  if (folder === null) return nothing;
  if (run.folderRemoved !== null) {
    const { files } = yield* changesOf(run, folder);
    return { ...nothing, files: files.map(withoutLines), kept: files };
  }
  if (readsFrom !== null) {
    const files = yield* (yield* RunLooks)
      .between({ folder, from: "start", to: readsFrom })
      .pipe(Effect.catch(fromRunner));
    const disk = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
    const written = Effect.provideContext(timesOf(folder, files), disk);
    return { ...nothing, files, times: written, now: { folder, moment: readsFrom } };
  }
  const look = yield* (yield* RunLooks).look({ runId, folder }, events);
  const { state, files } = look;
  return { ...nothing, files, times: look.times, now: { folder, moment: { state } } };
});

/** Both moments of a work, where the files of a run are there to compare. */
export const betweenOf = (work: FileWork, now: RunChanges["now"]) =>
  work.from === null || now === null
    ? null
    : { folder: now.folder, from: work.from, to: work.to === "now" ? now.moment : work.to };

const changedIn = Effect.fnUntraced(function* (work: FileWork, now: RunChanges["now"]) {
  const between = betweenOf(work, now);
  // One that changed nothing need not be compared.
  if (between === null || work.names?.length === 0) return null;
  return yield* (yield* RunLooks).between(between).pipe(
    Effect.map(changedBetween),
    Effect.catch((error) =>
      Effect.logWarning("Nobody can compare what a step changed", error).pipe(Effect.as(null)),
    ),
  );
});

/** What each work changed that was not put back since. A step that only reads is no work. */
export const claimsIn = Effect.fn("claimsIn")(function* ({ works, now }: RunChanges) {
  const standing = works.filter(({ isUndone }) => !isUndone);
  return yield* Effect.forEach(
    standing,
    (work) => Effect.map(changedIn(work, now), (changed): Claim => ({ work, changed })),
    { concurrency: 4 },
  );
});
