// The copy of the project that an agent draws in. It is what protects the person's own files. The
// person can write in its chat at any time, and what is made there for them is theirs: from then on
// the copy is never put back and never removed.
import { CallError } from "@combraton/drawing/views";
import { RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { Chats } from "./chats.ts";
import type { DrawingCopy } from "./records.ts";

/** Makes a copy with the project's files as they are now. */
export const makeCopy = Effect.fn("makeCopy")(
  function* (drawingId: string, projectFolder: string) {
    const folders = yield* RunFolders;
    const from = { projectFolder, copyFiles: [], prepareCommand: null, from: null };
    // Without its start, nobody could tell later what is new in it.
    const { folder, start } = yield* Effect.uninterruptibleMask((interruptible) =>
      interruptible(folders.create({ runId: drawingId, ...from })).pipe(
        Effect.flatMap(({ folder }) =>
          folders.save(folder).pipe(
            Effect.map((start) => ({ folder, start })),
            Effect.onError(() => Effect.ignore(folders.remove(folder))),
          ),
        ),
      ),
    );
    const copy: DrawingCopy = { drawingId, folder, start, chatId: null };
    return copy;
  },
  Effect.tapError((error) => Effect.logWarning("A copy to draw in could not be made", error)),
  // The usual reason is the project itself, such as another repository in it.
  Effect.mapError(
    ({ message }) =>
      new CallError({
        reason: "failed",
        message,
        nextAction: "If that is something in the project, change it there. Then let it draw again.",
      }),
  ),
);

/** Whether something in the copy can be made for the person. Nobody could tell it from the rest. */
const isForPerson = Effect.fnUntraced(function* ({ chatId }: DrawingCopy) {
  if (chatId === null) return false;
  const chats = yield* Chats;
  return (yield* chats.isAtWork(chatId)) || (yield* chats.personWrote(chatId));
});

/**
 * Takes back what the agent that draws did in its copy, unless the person wrote in its chat. Call it
 * when that agent has ended, and not later: from then on, what is new there is the person's.
 */
export const putBack = Effect.fn("putBack")(function* (copy: DrawingCopy) {
  if (yield* isForPerson(copy)) return;
  yield* (yield* RunFolders)
    .restore({ folder: copy.folder, to: copy.start })
    .pipe(Effect.catch((error) => Effect.logWarning("A copy could not be made as it was", error)));
});

const isInUse = Effect.fnUntraced(function* (copy: DrawingCopy) {
  const { folder } = copy;
  const isThere = yield* (yield* FileSystem.FileSystem)
    .exists(folder)
    .pipe(Effect.orElseSucceed(() => true));
  if (!isThere) return false;
  if (yield* isForPerson(copy)) return true;
  const isChanged = yield* (yield* RunFolders).changes(folder).pipe(
    Effect.map(({ files }) => files.length > 0),
    Effect.catch((error) =>
      Effect.logWarning("Nobody can tell what is in a copy, so it stays", { folder, error }).pipe(
        Effect.as(true),
      ),
    ),
  );
  // That look can take a while, and the person can have written in the meantime.
  return isChanged || (yield* isForPerson(copy));
});

/**
 * Removes a copy unless it can hold something of the person, and says whether it is gone. The person
 * cannot help with it, so it never fails.
 */
export const removeCopy = Effect.fn("removeCopy")(function* (copy: DrawingCopy) {
  if (yield* isInUse(copy)) return false;
  const { folder } = copy;
  return yield* (yield* RunFolders).remove(folder).pipe(
    Effect.as(true),
    Effect.catch((error) =>
      Effect.logWarning("A copy of a project could not be removed", { folder, error }).pipe(
        Effect.as(false),
      ),
    ),
  );
});
