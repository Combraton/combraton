// Looks at the folder of a run for every page that asks. Git reads the whole folder for it while an
// agent works there, so there is one look at a time, and at most one every three seconds.
import type { CallError } from "@combraton/drawing/views";
import { type FileDifference, type NumberedRunEvent, RunFolders } from "@combraton/runner";
import * as KeyedLock from "@combraton-base/shared/KeyedLock";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { fromRunner } from "./errors.ts";
import { BETWEEN_LOOKS } from "./file-news.ts";
import { Live } from "./live.ts";

/** What the last look found. `state` is the name of the files, so nobody has to look once more. */
export interface FilesLook {
  readonly began: number;
  readonly state: string;
  readonly files: readonly FileDifference[];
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
     * changed, or from before the last of these events, does not count any more.
     */
    readonly look: (
      run: LookOf,
      events: readonly NumberedRunEvent[],
    ) => Effect.Effect<FilesLook, CallError>;
  }
>()("@combraton/server/run-looks/RunLooks") {}

/** The files of a big run take a megabyte, and nobody reads many runs at once. */
const MOST_KEPT = 10;

/** Makes the looks, for a way to compare and one to know when the last sign of a run was given. */
export const makeRunLooks = Effect.fnUntraced(function* (
  compare: RunFolders["Service"]["compare"],
  lastSignOf: (runId: string) => number | null,
) {
  const oneByOne = yield* KeyedLock.make<string>();
  const kept = new Map<string, FilesLook>();

  const keep = (runId: string, look: FilesLook) => {
    kept.delete(runId);
    kept.set(runId, look);
    for (const oldest of [...kept.keys()].slice(0, -MOST_KEPT)) kept.delete(oldest);
  };

  const lookOrWait = Effect.fnUntraced(function* (
    { runId, folder }: LookOf,
    events: readonly NumberedRunEvent[],
  ) {
    const asked = yield* Clock.currentTimeMillis;
    const lastEvent = Date.parse(events.at(-1)?.at ?? "");
    const lastSign = Math.max(lastSignOf(runId) ?? 0, lastEvent || 0);
    const known = kept.get(runId);
    if (known !== undefined) {
      const isFresh = asked - known.began < BETWEEN_LOOKS;
      // A sign of the future comes from a clock that was put back since.
      if (isFresh && known.began >= Math.min(asked, lastSign)) return known;
      yield* Effect.sleep(
        Math.max(0, Math.min(BETWEEN_LOOKS, known.began + BETWEEN_LOOKS - asked)),
      );
    }
    const began = yield* Clock.currentTimeMillis;
    const found = yield* compare({ folder, from: "start", to: "now" }).pipe(
      Effect.catch(fromRunner),
    );
    const now: FilesLook = { began, ...found };
    keep(runId, now);
    return now;
  });

  return RunLooks.of({
    look: Effect.fn("RunLooks.look")((run, events) =>
      oneByOne.withLock(run.runId, lookOrWait(run, events)),
    ),
  });
});

/** One for the whole server, so that all pages share the looks. */
export const layerRunLooks = Layer.effect(
  RunLooks,
  Effect.gen(function* () {
    const folders = yield* RunFolders;
    return yield* makeRunLooks((between) => folders.compare(between), (yield* Live).filesNewsOf);
  }),
);
