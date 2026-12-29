// A changed picture, before or after a whole run or one round of one step.
import type { CallInput, NoPicture, RunFilePicture } from "@combraton/drawing/views";
import { RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { fromRunner } from "./errors.ts";
import { betweenOf } from "./run-changes.ts";
import { changesFor, partOfStep } from "./run-file-lines.ts";

const without = (noPicture: NoPicture["noPicture"]): NoPicture => ({
  noPicture,
  width: null,
  height: null,
  bytes: null,
});

/**
 * One side of a changed picture, or why there is none to show. Of a removed folder nobody has one,
 * because only text was kept. A name that is not among the changed files gets nothing.
 */
export const runFilePicture = Effect.fn("runFilePicture")(function* ({
  side,
  ...asked
}: CallInput<"runFilePicture">) {
  const changes = yield* changesFor(asked);
  const { now, files } = changes;
  const folders = yield* RunFolders;
  if (asked.stepId === null) {
    const { path } = asked;
    if (!files.some((file) => file.path === path)) return without("notChanged");
    if (now === null) return without("notKnown");
    const both = { folder: now.folder, from: "start", to: now.moment } as const;
    const found = yield* folders.pictureOf({ ...both, path, side }).pipe(Effect.catch(fromRunner));
    return found ?? without("notChanged");
  }
  const { part } = yield* partOfStep(asked, changes);
  if (part === undefined) return without("notChanged");
  // A step tells of a file that it moved as of two: the old name is gone, and the new one is there.
  const isOldName = part.movedFrom === asked.path && part.path !== asked.path;
  if (isOldName && side === "now") return without("notThere");
  const between = betweenOf(part.work, now);
  if (between === null) return without("notKnown");
  const found: RunFilePicture | null = yield* folders
    .pictureOf({ ...between, path: part.path, side })
    .pipe(
      Effect.catch((error) =>
        // The point is gone, and with it what the file was then.
        error.why === "notFound" ? Effect.succeed(null) : fromRunner(error),
      ),
    );
  if (found === null) return without("notKnown");
  const { movedFrom } = part;
  const isMoved = side === "before" && !isOldName && movedFrom !== undefined;
  return isMoved ? { ...found, movedFrom } : found;
}, Effect.scoped);
