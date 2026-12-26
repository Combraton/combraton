// Which files a step changed.
import type { StepHandle } from "@combraton/runner";
import { CheckpointRef } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";

import * as CheckpointStore from "../checkpointing/CheckpointStore.ts";
import { parseTurnDiffFilesFromNumstat } from "../checkpointing/Diffs.ts";
import { cannot, chatOf, namesOf, savedFilesOf, turnsOf } from "./stepChats.ts";

const refOf = (hash: string) => CheckpointRef.make(`refs/combraton/steps/${hash}`);

/** Keeps the files as they are before a step. The app compares only with the last turn of a chat. */
export const keepStart = Effect.fnUntraced(
  function* (key: string, folder: string) {
    const store = yield* CheckpointStore.CheckpointStore;
    const start = { cwd: folder, checkpointRef: refOf((yield* namesOf(key)).hash) };
    if (yield* store.hasCheckpointRef(start)) return;
    yield* store.captureCheckpoint(start);
  },
  Effect.mapError(cannot("The files before this step could not be saved.")),
);

/** The files that these turns of a step changed together. */
export const changedIn = Effect.fnUntraced(function* (
  step: StepHandle,
  first: number,
  last: number,
) {
  const { worktreePath } = yield* chatOf(step.chatId);
  const turns = (yield* turnsOf(step.chatId)).filter(
    ({ ordinal }) => ordinal >= first && ordinal <= last,
  );
  const saved = (yield* savedFilesOf(step.chatId, turns)).at(-1);
  if (worktreePath === null || saved === undefined) return [];
  const diff = yield* (yield* CheckpointStore.CheckpointStore)
    .diffCheckpoints({
      cwd: worktreePath,
      fromCheckpointRef: refOf((yield* namesOf(step.key)).hash),
      toCheckpointRef: saved.ref,
      ignoreWhitespace: false,
      format: "numstat",
    })
    .pipe(Effect.mapError(cannot("The changes of this step could not be read.")));
  return parseTurnDiffFilesFromNumstat(diff)
    .map(({ path }) => path)
    .toSorted();
});
