// The files that a run changed until now, and which of its steps changed which of them.
import { linesChanged } from "@combraton/drawing";
import type { FileChange, RunPlace } from "@combraton/drawing/views";
import {
  type FileDifference,
  type Moment,
  type NumberedRunEvent,
  RunFolders,
} from "@combraton/runner";
import * as Effect from "effect/Effect";

import { fromRunner } from "./errors.ts";
import { type FileWork, fileWorks } from "./file-works.ts";
import { changesOf } from "./look.ts";
import { Projects } from "./projects.ts";
import { folderNow, type RunRecord } from "./records.ts";
import { RunLooks } from "./run-looks.ts";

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
  /** What was kept of a removed folder, with the lines. */
  readonly kept: readonly FileChange[];
  readonly works: readonly FileWork[];
}

const withoutLines = ({ path, how, patch }: FileChange): FileDifference => {
  // A patch without a line is of an empty file, or of one with another mode.
  const lines = patch === null ? { added: null, removed: null } : linesChanged(patch);
  return { path, how, ...(lines ?? { added: 0, removed: 0 }) };
};

/** The files of a run as they are now, or as they were when its folder was removed. */
export const changesNow = Effect.fn("changesNow")(function* (
  run: RunRecord,
  events: readonly NumberedRunEvent[],
) {
  const { runId, folder } = run;
  const { works, readsFrom } = fileWorks(run, events);
  const nothing: RunChanges = { files: [], now: null, kept: [], works };
  if (folder === null) return nothing;
  if (run.folderRemoved !== null) {
    const { files } = yield* changesOf(run, folder);
    return { ...nothing, files: files.map(withoutLines), kept: files };
  }
  if (readsFrom !== null) {
    const { files } = yield* (yield* RunFolders)
      .compare({ folder, from: "start", to: readsFrom })
      .pipe(Effect.catch(fromRunner));
    return { ...nothing, files, now: { folder, moment: readsFrom } };
  }
  const { state, files } = yield* (yield* RunLooks).look({ runId, folder }, events);
  return { ...nothing, files, now: { folder, moment: { state } } };
});

/** Both moments of a work, where the files of a run are there to compare. */
export const betweenOf = (work: FileWork, now: RunChanges["now"]) =>
  work.from === null || now === null
    ? null
    : { folder: now.folder, from: work.from, to: work.to === "now" ? now.moment : work.to };

/** The files that a work changed, by every name they had. None when nobody can say it. */
const namesOf = Effect.fnUntraced(function* (work: FileWork, now: RunChanges["now"]) {
  if (work.names !== null) return work.names;
  const between = betweenOf(work, now);
  if (between === null) return [];
  const folders = yield* RunFolders;
  return yield* folders.compare(between).pipe(
    Effect.map(({ files }) =>
      files.flatMap(({ path, movedFrom }) =>
        movedFrom === undefined ? [path] : [path, movedFrom],
      ),
    ),
    Effect.catch((error) =>
      Effect.logWarning("Nobody can say what a step changed", error).pipe(Effect.as([])),
    ),
  );
});

/** A work with the names of all files that it changed and that were not put back since. */
export interface Claim {
  readonly work: FileWork;
  readonly names: ReadonlySet<string>;
}

/** Which files belong to which work. A step that only reads has none. */
export const claimsIn = Effect.fn("claimsIn")(function* ({ works, now }: RunChanges) {
  const standing = works.filter(({ isUndone }) => !isUndone);
  return yield* Effect.forEach(standing, (work) =>
    Effect.map(namesOf(work, now), (names): Claim => ({ work, names: new Set(names) })),
  );
});

/** Whether a work changed this file, under the name of now or the one before. */
export const isOf = (
  { names }: Claim,
  { path, movedFrom }: Pick<FileDifference, "path" | "movedFrom">,
) => names.has(path) || (movedFrom !== undefined && names.has(movedFrom));
