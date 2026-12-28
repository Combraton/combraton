// Looks at the files outside that agents told of: whether they are there, never what is in them.
import type { ToldFileView } from "@combraton/drawing/views";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import { isNetworkPath } from "@combraton-base/shared/path";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import type { toldIn } from "./run-past.ts";

/** A file as an agent told it, and when the run began in which the agent worked. */
export type Told = ReturnType<typeof toldIn>[number] & {
  readonly name: string;
  readonly runBegan: string;
};

type Found = Pick<
  ToldFileView,
  "state" | "opens" | "kind" | "size" | "changedAt" | "changedSinceStart"
>;

const nothingKnown = { opens: null, kind: null, size: null, changedAt: null } as const;
const without = (state: "gone" | "notLooked"): Found => ({
  state,
  ...nothingKnown,
  changedSinceStart: null,
});

/**
 * The place on this computer that a told path names, or `null` for one that nobody should touch. To
 * ask for a file on another computer can already hand it the person's name and password.
 */
const placeOf = Effect.fnUntraced(function* (told: string) {
  const path = yield* Path.Path;
  const home = yield* HostProcess.HomeDirectory;
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(told)) return null;
  const whole = /^~[\\/]/.test(told) ? path.join(home, told.slice(2)) : told;
  return isNetworkPath(told) || isNetworkPath(whole) || !path.isAbsolute(whole)
    ? null
    : path.normalize(whole);
});

const kinds: Partial<Record<FileSystem.File.Type, ToldFileView["kind"]>> = {
  File: "file",
  Directory: "folder",
  SymbolicLink: "link",
};

const lookAtPlace = Effect.fnUntraced(
  function* (place: string, runBegan: string) {
    // `lstat` does not follow a link, and it reads nothing of what is in a file.
    const { type, size, mtime } = yield* (yield* FileSystem.FileSystem).lstat(place);
    const changed = Option.getOrNull(mtime);
    const began = DateTime.toEpochMillis(DateTime.makeUnsafe(runBegan));
    const found: Found = {
      state: "there",
      opens: place,
      kind: kinds[type] ?? "other",
      size: type === "File" ? Number(size) : null,
      changedAt: changed && changed.toISOString(),
      changedSinceStart: changed && changed.getTime() >= began,
    };
    return found;
  },
  Effect.catchTags({
    PlatformError: ({ reason }) =>
      Effect.succeed(without(reason._tag === "NotFound" ? "gone" : "notLooked")),
  }),
  // A disk that sleeps or is gone can hold the answer back for minutes.
  Effect.timeoutOrElse({
    duration: "2 seconds",
    orElse: () => Effect.succeed(without("notLooked")),
  }),
);

/**
 * Each told file once, with the words that were told last. What lies in `folder`, where the run
 * worked, is left out: the receipt knows better what was changed there.
 */
export const lookAtTold = Effect.fn("lookAtTold")(function* (
  told: readonly Told[],
  folder: string | null,
) {
  const { sep } = yield* Path.Path;
  const placed = yield* Effect.forEach(told, (one) =>
    Effect.map(placeOf(one.path), (place) => ({ one, place })),
  );
  const outside = placed.filter(
    ({ place }) => place === null || folder === null || !`${place}${sep}`.startsWith(folder + sep),
  );
  const once = new Map(outside.map((found) => [found.place ?? found.one.path, found]));
  return yield* Effect.forEach(
    once.values(),
    ({ one: { path, what, stepId, name, runBegan }, place }) =>
      Effect.map(
        place === null ? Effect.succeed(without("notLooked")) : lookAtPlace(place, runBegan),
        (found): ToldFileView => ({ path, what, stepId, name, ...found }),
      ),
    { concurrency: 8 },
  );
});
