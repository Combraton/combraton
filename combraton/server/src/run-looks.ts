// Looks at the folder of a run for every page that asks. Git reads the whole folder for it while an
// agent works there, so there is one look at a time, and git rests after each for as long as it worked.
import type { CallError } from "@combraton/drawing/views";
import {
  type Between,
  type FileDifference,
  type Moment,
  type NumberedRunEvent,
  RunFolders,
  type RunnerError,
} from "@combraton/runner";
import * as KeyedLock from "@combraton-base/shared/KeyedLock";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import type * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";

import { fromRunner } from "./errors.ts";
import { BETWEEN_LOOKS } from "./file-news.ts";
import { Live } from "./live.ts";
import { timesOf, type WrittenAt } from "./written-at.ts";

type Files = readonly FileDifference[];
type Compare = RunFolders["Service"]["compare"];
type AskTimes = (folder: string, files: Files) => Effect.Effect<WrittenAt>;

/** What the last look found. `state` is the name of the files, so nobody has to look once more. */
export interface FilesLook {
  readonly state: string;
  readonly files: Files;
  /** When these files were written last. The disk is asked once, for the first who wants to know. */
  readonly times: Effect.Effect<WrittenAt>;
}

interface LookOf {
  readonly runId: string;
  readonly folder: string;
}

/** The files of the runs as they were a moment ago. */
export class RunLooks extends Context.Service<
  RunLooks,
  {
    /**
     * What is different from the start of a run. A look from before the last sign that files may have
     * changed, or from before the last of these events, does not count any more. Until the scope
     * closes there is no other look, so git can read the files of this one by its `state`.
     */
    readonly look: (
      run: LookOf,
      events: readonly NumberedRunEvent[],
    ) => Effect.Effect<FilesLook, CallError, Scope.Scope>;
    /** What is different between two moments that have a name. They stay as they are. */
    readonly between: (between: Between) => Effect.Effect<Files, RunnerError>;
  }
>()("@combraton/server/run-looks/RunLooks") {}

/** The files of a big run take a megabyte, and nobody reads many runs at once. */
const MOST_KEPT = 10;
const MOST_FILES_KEPT = 100_000;
/** More than ever read at once. A look needs all of them, so it waits for everybody who reads. */
const READERS = 1_000_000;

interface Kept {
  readonly began: number;
  readonly ended: number;
  /** `null` after a look that failed. */
  readonly look: FilesLook | null;
}

/** How long git rests after a look. */
const pauseAfter = ({ began, ended, look }: Kept) =>
  Math.max(look === null ? 0 : BETWEEN_LOOKS, ended - began);

const nameOf = (moment: Moment) =>
  typeof moment === "string" ? moment : "state" in moment ? moment.state : moment.ref;

/** Asks once for what is different between two moments, and forgets the oldest answers. */
const makeBetween = (compare: Compare) => {
  const known = new Map<string, Files>();
  let count = 0;
  return Effect.fnUntraced(function* (between: Between) {
    const { folder, from, to } = between;
    const key = [folder, nameOf(from), nameOf(to)].join("\0");
    const found = known.get(key) ?? (yield* compare(between)).files;
    if (!known.has(key)) count += found.length + 1;
    known.delete(key);
    known.set(key, found);
    for (const [oldest, files] of known) {
      if (count <= MOST_FILES_KEPT) break;
      known.delete(oldest);
      count -= files.length + 1;
    }
    return found;
  });
};

/** Looks at folders and keeps what the last looks found. */
const makeKeptLooks = (compare: Compare, writtenAt: AskTimes) => {
  const kept = new Map<string, Kept>();
  const keep = (runId: string, look: Kept) => {
    kept.delete(runId);
    kept.set(runId, look);
    for (const oldest of [...kept.keys()].slice(0, -MOST_KEPT)) kept.delete(oldest);
  };
  const lookNow = Effect.fnUntraced(function* ({ runId, folder }: LookOf) {
    const began = yield* Clock.currentTimeMillis;
    // From here on git takes the files of the last look away.
    kept.delete(runId);
    const found = yield* compare({ folder, from: "start", to: "now" }).pipe(
      Effect.tapError(() =>
        Effect.map(Clock.currentTimeMillis, (ended) => keep(runId, { began, ended, look: null })),
      ),
      Effect.catch(fromRunner),
    );
    // A page that goes away must not break off what the others wait for.
    const times = yield* Effect.cached(Effect.uninterruptible(writtenAt(folder, found.files)));
    const look: FilesLook = { ...found, times };
    keep(runId, { began, ended: yield* Clock.currentTimeMillis, look });
    return look;
  });
  return { kept, lookNow };
};

/** Makes the looks, for a way to compare and one to know when the last sign of a run was given. */
export const makeRunLooks = Effect.fnUntraced(function* (
  compare: Compare,
  lastSignOf: (runId: string) => number | null,
  writtenAt: AskTimes,
) {
  const oneByOne = yield* KeyedLock.make<string>();
  const { kept, lookNow } = makeKeptLooks(compare, writtenAt);
  const reading = new Map<string, Semaphore.Semaphore>();

  const readersOf = (runId: string) => {
    const readers = reading.get(runId) ?? Semaphore.makeUnsafe(READERS);
    reading.set(runId, readers);
    return readers;
  };

  const lookOrWait = Effect.fnUntraced(function* (
    run: LookOf,
    events: readonly NumberedRunEvent[],
  ) {
    const asked = yield* Clock.currentTimeMillis;
    const lastEvent = Date.parse(events.at(-1)?.at ?? "");
    const lastSign = Math.max(lastSignOf(run.runId) ?? 0, lastEvent || 0);
    const known = kept.get(run.runId);
    if (known !== undefined) {
      const pause = pauseAfter(known);
      const isFresh = asked - known.ended < pause;
      // A sign of the future comes from a clock that was put back since.
      const isNewest = known.began >= Math.min(asked, lastSign);
      if (known.look !== null && isFresh && isNewest) return known.look;
      yield* Effect.sleep(Math.max(0, Math.min(pause, known.ended + pause - asked)));
    }
    return yield* readersOf(run.runId).withPermits(READERS)(lookNow(run));
  });

  return RunLooks.of({
    look: Effect.fn("RunLooks.look")((run, events) =>
      oneByOne.withLock(
        run.runId,
        lookOrWait(run, events).pipe(Effect.tap(() => readersOf(run.runId).takeScoped(1))),
      ),
    ),
    between: Effect.fn("RunLooks.between")(makeBetween(compare)),
  });
});

/** One for the whole server, so that all pages share the looks. */
export const layerRunLooks = Layer.effect(
  RunLooks,
  Effect.gen(function* () {
    const folders = yield* RunFolders;
    const disk = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
    return yield* makeRunLooks(
      (between) => folders.compare(between),
      (yield* Live).filesNewsOf,
      (folder, files) => Effect.provideContext(timesOf(folder, files), disk),
    );
  }),
);
