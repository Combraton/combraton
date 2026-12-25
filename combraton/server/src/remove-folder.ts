// Removes the folder of a run for good, when the person says so and saw what is in it.
import { RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { fromRunner, notNow } from "./errors.ts";
import { Following } from "./following.ts";
import { Live } from "./live.ts";
import { refuseAtWork } from "./merge.ts";
import { homeOf, isWorkOver, nameOf } from "./old-folders.ts";
import { keepReceipt, lookAndKeep } from "./receipt.ts";
import type { RunRecord } from "./records.ts";
import { Store } from "./store.ts";

const setRemoved = Effect.fnUntraced(function* (
  runId: string,
  folderRemoved: RunRecord["folderRemoved"],
) {
  yield* (yield* Store).changeRun(runId, (run) => ({ ...run, folderRemoved }));
});

/** Keeps what the comparison, the receipt and the steps say about the files, as long as they are there. */
const keepWhatItSays = Effect.fnUntraced(function* (run: RunRecord, folder: string, seen: string) {
  const store = yield* Store;
  const changes = yield* lookAndKeep(run, folder).pipe(
    Effect.map((look) => look.changes),
    // The person may also remove what nobody can read. The list says so with an empty name.
    Effect.orElseSucceed(() => null),
  );
  if (nameOf(changes) !== seen) {
    return yield* notNow(
      "The files of this run are others than you saw in the list.",
      "Look at the list again.",
    );
  }
  if ((yield* store.run(run.runId)).receipt === null) yield* keepReceipt(run.runId);
  if (changes !== null) yield* store.keepChanges(run.runId, changes);
});

/** A project of another run can lie in this folder. That run needs its files, and git its commits. */
const refuseHome = Effect.fnUntraced(function* (runId: string, folder: string) {
  const path = yield* Path.Path;
  const home = homeOf(runId, folder);
  const isInside = ({ plan, folder: theirs, folderRemoved }: RunRecord) => {
    const way = path.relative(home, plan.projectFolder);
    const isBelow = !path.isAbsolute(way) && way.split(path.sep)[0] !== "..";
    return isBelow && theirs !== null && folderRemoved !== "done";
  };
  if (!(yield* (yield* Store).runs).some(isInside)) return;
  return yield* notNow(
    "Another run started from inside this folder and still needs it.",
    "Remove the folder of that run first.",
  );
});

/** It is marked before, so that nobody goes on in half a folder, or merges one, after a crash. */
const takeAway = Effect.fnUntraced(function* (runId: string, folder: string) {
  const fs = yield* FileSystem.FileSystem;
  yield* setRemoved(runId, "begun");
  yield* (yield* RunFolders).remove(folder).pipe(
    Effect.catch(fromRunner),
    // It goes as a whole or not at all, so one that is still there can be used as before.
    Effect.tapError(() =>
      fs.exists(folder).pipe(
        Effect.orElseSucceed(() => false),
        Effect.flatMap((isThere) => (isThere ? setRemoved(runId, null) : Effect.void)),
      ),
    ),
  );
  yield* setRemoved(runId, "done");
});

/**
 * Removes the folder of a run whose work is over, when its files are still those the person saw. The
 * drawing, the chats, the comparison and the receipt stay. Removing it twice is fine.
 */
export const removeOldFolder = Effect.fn("removeOldFolder")(function* (input: {
  readonly runId: string;
  /** The `state` that the list gave. */
  readonly seen: string;
}) {
  const { runId, seen } = input;
  const store = yield* Store;
  const { workId } = yield* store.run(runId);
  const remove = Effect.gen(function* () {
    const run = yield* store.run(runId);
    if (run.folder === null || run.folderRemoved === "done") return;
    if (!isWorkOver(yield* store.runsOf(workId))) {
      return yield* notNow("This work is not over yet.", "Wait for its end, or end it first.");
    }
    yield* refuseHome(runId, run.folder);
    yield* refuseAtWork(run);
    if (run.folderRemoved === null) yield* keepWhatItSays(run, run.folder, seen);
    yield* takeAway(runId, run.folder);
  });
  const live = yield* Live;
  yield* (yield* Following)
    .oneByOne(workId)(remove)
    .pipe(Effect.ensuring(live.refresh(workId).pipe(Effect.ignore({ log: true }))));
  return {};
});
