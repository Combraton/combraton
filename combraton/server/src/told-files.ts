// Looks at the files outside that agents told of: whether they are there, never what is in them.
import type { ToldFileView } from "@combraton/drawing/views";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import { isNetworkPath } from "@combraton-base/shared/path";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";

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

// A look at a disk that does not answer holds one of the four threads that Node has for all files, and
// nothing breaks it off. So there are at most two at once for the whole server, however many ask.
const threads = Semaphore.makeUnsafe(2);
const MOST_LOOKED_AT = 50;

/** Makes a look that goes on alone when nobody waits any more: its thread is free once the disk answers. */
const onAThread = <A, E>(look: Effect.Effect<A, E>) =>
  Effect.uninterruptibleMask((restore) =>
    restore(threads.take(1)).pipe(
      Effect.andThen(Effect.forkDetach(Effect.ensuring(look, threads.release(1)))),
      Effect.flatMap((fiber) => restore(Fiber.join(fiber))),
    ),
  );

const lookAtPlace = Effect.fnUntraced(
  function* (place: string, runBegan: string) {
    // `lstat` does not follow a link, and it reads nothing of what is in a file.
    const { type, size, mtime } = yield* onAThread((yield* FileSystem.FileSystem).lstat(place));
    const changed = Option.getOrNull(mtime);
    // `null` when it cannot be read. Then nobody knows whether the file is older.
    const began = Option.getOrNull(Option.map(DateTime.make(runBegan), DateTime.toEpochMillis));
    const found: Found = {
      state: "there",
      opens: place,
      kind: kinds[type] ?? "other",
      size: type === "File" ? Number(size) : null,
      changedAt: changed && changed.toISOString(),
      changedSinceStart: changed && began !== null ? changed.getTime() >= began : null,
    };
    return found;
  },
  Effect.catchTags({
    PlatformError: ({ reason }) =>
      Effect.succeed(without(reason._tag === "NotFound" ? "gone" : "notLooked")),
  }),
  // A disk that sleeps or is gone can hold the answer back for minutes. The wait for a thread counts too.
  Effect.timeoutOrElse({
    duration: "2 seconds",
    orElse: () => Effect.succeed(without("notLooked")),
  }),
);

/**
 * Whether a folder on the way to a place is a link, or nobody can say it. The person's own home folder
 * may be one, and so may those of the system right below the root, such as `/tmp` on a Mac.
 */
const isBehindALink = Effect.fnUntraced(
  function* (place: string) {
    const fs = yield* FileSystem.FileSystem;
    const { dirname, parse } = yield* Path.Path;
    const home = yield* HostProcess.HomeDirectory;
    const { root } = parse(place);
    let folder = dirname(place);
    while (folder !== home && dirname(folder) !== root) {
      if ((yield* onAThread(fs.lstat(folder))).type === "SymbolicLink") return true;
      folder = dirname(folder);
    }
    return false;
  },
  Effect.timeout("2 seconds"),
  Effect.orElseSucceed(() => true),
);

/** Looks at one told file as it is now, to open it. One behind a linked folder is a link too. */
export const findTold = Effect.fn("findTold")(function* (told: string) {
  const place = yield* placeOf(told);
  if (place === null) return without("notLooked");
  const found = yield* lookAtPlace(place, DateTime.formatIso(yield* DateTime.now));
  if (found.state !== "there" || !(yield* isBehindALink(place))) return found;
  return { ...found, kind: "link" as const };
});

/**
 * Each told file once, with the words that were told last. What lies in `folder`, where the run
 * worked, is left out: the receipt knows better what was changed there. Only the first files are
 * looked at, the others are "notLooked".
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
    ({ one: { path, what, stepId, name, runBegan }, place }, index) =>
      Effect.map(
        place === null || index >= MOST_LOOKED_AT
          ? Effect.succeed(without("notLooked"))
          : lookAtPlace(place, runBegan),
        (found): ToldFileView => ({ path, what, stepId, name, ...found }),
      ),
    { concurrency: "unbounded" },
  );
});
