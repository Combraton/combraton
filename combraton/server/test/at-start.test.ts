// The app starts with several runs, one of them hangs, and the person can be faster than the start.
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { launchAll, launchFound } from "../src/at-start.ts";
import type { RunRecord } from "../src/records.ts";
import { layerStore, Store } from "../src/store.ts";
import { layerDatabase, makeTestPlace, startWork, type TestPlace } from "./testkit.ts";

/** Uses the saved runs of a place in which no server is open. */
const inStore = <A, E>({ database }: TestPlace, work: Effect.Effect<A, E, Store>) =>
  work.pipe(
    Effect.provide(layerStore.pipe(Layer.provide(layerDatabase(database))), { local: true }),
  );

const trouble = { why: "restarted", text: "Lost.", output: null } as const;

/** Whether a start of the app launches the only run, after somebody has changed what it found. */
const isLaunched = Effect.fnUntraced(function* (
  meanwhile: (run: RunRecord) => RunRecord,
  isCarried = false,
  before: (run: RunRecord) => RunRecord = (run) => run,
) {
  const place = yield* makeTestPlace;
  const { runId } = yield* place.whileOpen((server) => startWork(server));
  const launch = Effect.gen(function* () {
    const store = yield* Store;
    yield* store.changeRun(runId, before);
    const found = yield* store.run(runId);
    yield* store.changeRun(runId, meanwhile);
    let launched = 0;
    yield* launchFound(
      found,
      Effect.succeed(isCarried),
      Effect.sync(() => {
        launched += 1;
      }),
    );
    return launched === 1;
  });
  return yield* inStore(place, launch);
}, Effect.scoped);

const asItWas = (run: RunRecord) => run;

describe("a start of the app", () => {
  it.live("goes on with the next run while the launch of one never answers", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen((server) => Effect.all([startWork(server), startWork(server)]));
      const [first, second] = yield* inStore(
        place,
        Effect.flatMap(Store, ({ runs }) => runs),
      );
      const isLaunchedToo = yield* Deferred.make<void>();
      yield* launchAll([first!, second!], ({ runId }) =>
        runId === first!.runId ? Effect.never : Deferred.succeed(isLaunchedToo, undefined),
      ).pipe(Effect.forkScoped);
      yield* Deferred.await(isLaunchedToo);
    }).pipe(Effect.scoped),
  );

  it.live("leaves a run alone that is followed already", () =>
    Effect.gen(function* () {
      expect(yield* isLaunched(asItWas)).toBe(true);
      expect(yield* isLaunched(asItWas, true)).toBe(false);
    }),
  );

  it.live("leaves a run alone that the person ended or went on with meanwhile", () =>
    Effect.gen(function* () {
      const inTrouble = (run: RunRecord) => ({ ...run, trouble });
      expect(yield* isLaunched(asItWas, false, inTrouble)).toBe(true);
      expect(yield* isLaunched((run) => ({ ...run, trouble: null }), false, inTrouble)).toBe(false);
      expect(yield* isLaunched((run) => ({ ...run, endedAt: run.startedAt }))).toBe(false);
    }),
  );

  it.live("does not stop what the first click has begun", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { workId, runId } = yield* place.whileOpen((server) => startWork(server));
      const isStarting = yield* Deferred.make<void>();
      const seen = { starts: 0, stopped: 0 };
      Object.assign(place.runs, {
        start: () =>
          Effect.sync(() => {
            seen.starts += 1;
          }).pipe(
            Effect.andThen(Deferred.succeed(isStarting, undefined)),
            Effect.andThen(Effect.never),
            Effect.onInterrupt(() =>
              Effect.sync(() => {
                seen.stopped += 1;
              }),
            ),
          ),
      });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const clicks = Array.from({ length: 5 }, () => server.startRun({ workId, seen: 1 }));
          expect(yield* Effect.all(clicks, { concurrency: "unbounded" })).toContainEqual({ runId });
          yield* Deferred.await(isStarting);
          yield* Effect.replicateEffect(server.startRun({ workId, seen: 1 }), 10);
          expect(seen).toEqual({ starts: 1, stopped: 0 });
        }),
      );
    }).pipe(Effect.scoped),
  );
});
