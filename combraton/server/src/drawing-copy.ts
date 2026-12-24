// The copy of the project that an agent draws in. It is what protects the person's own files.
import { CallError } from "@combraton/drawing/views";
import { RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";

/** Makes a copy with the project's files as they are now, and gives its folder. */
export const makeCopy = Effect.fn("makeCopy")(function* (drawingId: string, projectFolder: string) {
  const { folder } = yield* (yield* RunFolders)
    .create({
      runId: drawingId,
      projectFolder,
      copyFiles: [],
      prepareCommand: null,
      from: null,
    })
    .pipe(
      Effect.tapError((error) => Effect.logWarning("A copy to draw in could not be made", error)),
      // The usual reason is the project itself, such as another repository in it.
      Effect.mapError(
        ({ message }) =>
          new CallError({
            reason: "failed",
            message,
            nextAction:
              "If that is something in the project, change it there. Then let it draw again.",
          }),
      ),
    );
  return folder;
});

/** Removes a copy, and says whether it is gone. The person cannot help with it, so it never fails. */
export const removeCopy = Effect.fn("removeCopy")(function* (folder: string) {
  return yield* (yield* RunFolders).remove(folder).pipe(
    Effect.as(true),
    Effect.catch((error) =>
      Effect.logWarning("A copy of a project could not be removed", { folder, error }).pipe(
        Effect.as(false),
      ),
    ),
  );
});
