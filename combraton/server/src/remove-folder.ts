// Removes the folder of a run for good, when the person says so and saw what is in it.
import { RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { fromRunner, notNow } from "./errors.ts";
import { Following } from "./following.ts";
import { Live } from "./live.ts";
import { homeOf, isStillWhole, isWorkOver, nameOf } from "./old-folders.ts";
import { keepReceipt, lookAndKeep } from "./receipt.ts";
import type { RunRecord } from "./records.ts";
import { refuseAtWork } from "./still-at-work.ts";
import { Store } from "./store.ts";
import { readEnd } from "./unread-end.ts";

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

/** The path without links, or as it is when nothing is there. */
const realPathOf = Effect.fnUntraced(function* (place: string) {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.realPath(place).pipe(Effect.orElseSucceed(() => place));
});

/** Whether a run still has its folder, and its project is in this place or below it. */
const needsPlace = Effect.fnUntraced(function* ({ plan, folder }: RunRecord, place: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  if (folder === null || !(yield* fs.exists(folder).pipe(Effect.orElseSucceed(() => true)))) {
    return false;
  }
  const way = path.relative(place, yield* realPathOf(plan.projectFolder));
  return !path.isAbsolute(way) && way.split(path.sep)[0] !== "..";
});

/** A project of another run can lie in this folder. That run needs its files, and git its commits. */
const refuseHome = Effect.fnUntraced(function* (runId: string, folder: string) {
  const place = yield* realPathOf(homeOf(runId, folder));
  const others = (yield* (yield* Store).runs).filter((run) => run.folderRemoved !== "done");
  const inside = yield* Effect.filter(others, (run) => needsPlace(run, place));
  if (inside.length === 0) return;
  return yield* notNow(
    "Another run started from inside this folder and still needs it.",
    "Remove the folder of that run first.",
  );
});

/** It is marked before, so that nobody goes on in half a folder, or merges one, after a crash. */
const takeAway = Effect.fnUntraced(function* (runId: string, folder: string) {
  yield* setRemoved(runId, "begun");
  yield* (yield* RunFolders).remove(folder).pipe(
    Effect.catch(fromRunner),
    Effect.tapError(() =>
      Effect.flatMap(isStillWhole(runId, folder), (isWhole) =>
        isWhole ? setRemoved(runId, null) : Effect.void,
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
    const run = yield* readEnd(yield* store.run(runId));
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
