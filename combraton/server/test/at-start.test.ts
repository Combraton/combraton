// The app starts with several runs, one of them hangs, and the person can be faster than the start.
import { layerEmpty } from "@combraton/memory";
import { DrawingRuns, RunFolders, RunLog } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";

import { launchAll, launchFound } from "../src/at-start.ts";
import { Following, layerFollowing } from "../src/following.ts";
import { layerLive } from "../src/live.ts";
import { Projects } from "../src/projects.ts";
import type { RunRecord } from "../src/records.ts";
import { layerStore, Store } from "../src/store.ts";
import { layerChats } from "./fake-chats.ts";
import { layerClockOf } from "./fake-clock.ts";
import { layerReadyOf } from "./fake-ready.ts";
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

/** The store, in which each look at a run waits first for what `wait` gives. */
const layerSlowStore = (wait: () => Effect.Effect<void>) =>
  Layer.effect(
    Store,
    Effect.map(Store, (store) =>
      Store.of({
        ...store,
        run: (runId) => Effect.andThen(Effect.suspend(wait), store.run(runId)),
      }),
    ),
  );

/** What follows runs, without the rest of the server, over that store. */
const followingOver = (place: TestPlace, wait: () => Effect.Effect<void>) => {
  const outside = Layer.mergeAll(
    Layer.succeed(DrawingRuns, place.runs),
    Layer.succeed(RunFolders, place.folders),
    Layer.succeed(RunLog, place.log),
    Layer.succeed(Projects, {
      folderOf: () => Effect.succeed(place.project),
      placeOf: () => Effect.succeed({ name: "~/code/my project", kind: "own" }),
      topOf: (top) => Effect.succeed(top),
    }),
    layerReadyOf(place.agents),
    layerClockOf(place.clock),
    layerChats(place.agents, place.chats, place.asText),
    layerEmpty,
    NodeServices.layer,
  );
  return Layer.build(
    layerFollowing.pipe(
      Layer.provide(layerSlowStore(wait)),
      Layer.provide(layerLive),
      Layer.provide(layerStore),
      Layer.provide(outside),
      Layer.provide(layerDatabase(place.database)),
    ),
  ).pipe(Effect.map(Context.get(Following)));
};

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

  // Each looks at the run twice before it launches it, and the start of the app begins. So both have
  // seen that nobody follows the run before one of them goes on.
  it.live.each([
    { name: "the click", heldAt: [2] },
    { name: "the start of the app", heldAt: [1, 3] },
  ])("starts a run once when $name comes first and the other right behind", ({ heldAt }) =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { runId } = yield* place.whileOpen((server) => startWork(server));
      const isStarted = yield* Deferred.make<void>();
      const held = yield* Effect.forEach(heldAt, () => Deferred.make<void>());
      const seen = { starts: 0, stopped: 0, looks: 0 };
      const begin = Effect.suspend(() => {
        seen.starts += 1;
        return Effect.andThen(Deferred.succeed(isStarted, undefined), Effect.never);
      }).pipe(Effect.onInterrupt(() => Effect.sync(() => (seen.stopped += 1))));
      Object.assign(place.runs, { start: () => begin });
      const { carryOn } = yield* followingOver(place, () => {
        seen.looks += 1;
        const own = held[heldAt.indexOf(seen.looks)];
        return own === undefined ? Effect.void : Deferred.await(own);
      });
      const until = (looks: number) =>
        Effect.repeat(Effect.yieldNow, { until: () => seen.looks >= looks });
      yield* until(heldAt[0]!);
      const click = yield* carryOn(runId).pipe(Effect.forkChild);
      yield* until(heldAt.at(-1)!);
      // Where the click is not held, it has launched the run by now.
      if (heldAt.length === 1) yield* Deferred.await(isStarted);
      yield* Deferred.succeed(held[0]!, undefined);
      yield* Deferred.await(isStarted);
      yield* Effect.forEach(held, (one) => Deferred.succeed(one, undefined));
      yield* Fiber.join(click);
      yield* Effect.replicateEffect(
        inStore(
          place,
          Effect.flatMap(Store, ({ runs }) => runs),
        ),
        10,
      );
      expect(seen).toMatchObject({ starts: 1, stopped: 0 });
    }).pipe(Effect.scoped),
  );
});
