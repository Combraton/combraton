// The files of a run's folder before and after its steps.
import type { Step } from "@combraton/drawing";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { RunnerError } from "./errors.ts";
import { type FilePoint, RunFolders } from "./folders.ts";
import type { RunHistory } from "./history.ts";
import { mayChangeFiles } from "./next-move.ts";
import { RunLog } from "./run-log.ts";
import type { RunInput } from "./runs.ts";
import type { StepEnd } from "./slot.ts";

/** Fails when the folder of a run was removed, before anything works in it. */
export const checkFolder = Effect.fnUntraced(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem;
  if (yield* fs.exists(folder).pipe(Effect.orElseSucceed(() => false))) return;
  const message = "The folder of this run is gone, so the work cannot go on.";
  return yield* new RunnerError({ why: "folderMissing", message });
});

/**
 * The files before a step. A redo of an agent that changes files goes back to them first. Anything
 * else runs again on the files as they are, because the person may have mended them.
 */
export const filesBefore = Effect.fnUntraced(function* (
  { folder }: RunInput,
  history: RunHistory,
  step: Step,
) {
  const folders = yield* RunFolders;
  const known = history.steps.get(step.id);
  // Saved before a restart of the app. An agent may have changed files since.
  const saved = known?.working?.filesBefore ?? known?.starting?.filesBefore;
  if (saved != null) return saved;
  if (known?.reason.how === "redo" && known.filesBefore !== null && mayChangeFiles(step)) {
    yield* folders.restore({ folder, to: known.filesBefore });
    // Not saved again: if that failed, to go on would put the files back a second time.
    return known.filesBefore;
  }
  return yield* folders.save(folder);
});

const MOST_NAMES = 20;
const someOf = (paths: readonly string[]) => ({
  paths: paths.slice(0, MOST_NAMES),
  count: paths.length,
});

/**
 * What a command did to the files, for the event of its end. Without an answer the run goes on, and
 * the command proves nothing.
 */
export const filesOfCommand = Effect.fnUntraced(
  function* (folder: string, from: FilePoint) {
    const { before, after, changed, added } = yield* (yield* RunFolders).since({ folder, from });
    return { files: { before, after, changed: someOf(changed), added: someOf(added) } };
  },
  Effect.catch((error) =>
    Effect.logWarning("The files after a command could not be named", error).pipe(Effect.as({})),
  ),
);

/** Puts back what readers changed, and says for each of them which of its files that were. */
export const undoChanges = Effect.fnUntraced(function* (
  { runId, folder }: RunInput,
  before: FilePoint,
  ended: readonly { readonly stepId: string; readonly end: StepEnd }[],
) {
  const undone = yield* (yield* RunFolders).restore({ folder, to: before });
  const reported = new Set(ended.flatMap(({ end }) => end.changedFiles));
  // The reader that ended last has to stand for a file that nobody reported.
  const rest = undone.filter((file) => !reported.has(file));
  const events = ended.map(({ stepId, end }, index) => {
    const own = undone.filter((file) => end.changedFiles.includes(file));
    const files = index === ended.length - 1 ? [...own, ...rest] : own;
    return { type: "changesUndone" as const, stepId, files };
  });
  yield* (yield* RunLog).append(
    runId,
    events.filter(({ files }) => files.length > 0),
  );
});
