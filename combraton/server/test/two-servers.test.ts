// Two servers on the same data. Each looks whether a run is open before it starts one, and the other can
// start one right after that. Still no two runs of one work are ever open at once.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import type { Handlers } from "../src/index.ts";
import { lines, runsOf, scheduled } from "./schedules.ts";
import { finish } from "./second-path.ts";
import { createWork, makeTestPlace, projectId, setup, type TestPlace } from "./testkit.ts";

interface Both {
  readonly place: TestPlace;
  readonly mine: Handlers;
  readonly theirs: Handlers;
  /** Lets the first server look at the clock. That of the place belongs to the second one. */
  readonly look: Effect.Effect<void>;
}

const withTwo = <E>(name: string, work: (both: Both) => Effect.Effect<void, E>) =>
  it.live(name, () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen((mine) => {
        const { look } = place.clock;
        return place.whileOpen((theirs) => work({ place, mine, theirs, look }));
      });
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

/** The next start stands still in the middle, until the other server has done this. */
const inTheMiddle = ({ folders }: TestPlace, other: Effect.Effect<unknown, Error>) => {
  const { inspect } = folders;
  let isFirst = true;
  Object.assign(folders, {
    inspect: (folder: string) => {
      const before = isFirst ? Effect.orDie(other) : Effect.void;
      isFirst = false;
      return Effect.andThen(before, inspect(folder));
    },
  });
};

/**
 * Whether the start of a new path reads the events, and not the receipt of the run before it. That one
 * is made in the background, and can still be under way when the page says that the run is done.
 */
const IsNewPath = Context.Reference<boolean>("@combraton/server/test/isNewPath", {
  defaultValue: () => false,
});

/** How many runs and paths of a work are open. */
const openOf = (server: Handlers, workId: string) =>
  Effect.map(runsOf(server, workId), (runs) =>
    runs.flatMap(({ paths }) => paths).filter(({ state }) => state === "running"),
  );

describe("no two runs of one work are open at once", () => {
  withTwo(
    "when the person starts one while the clock starts one",
    Effect.fnUntraced(function* ({ place, mine, theirs, look }) {
      const workId = yield* scheduled(mine);
      place.clock.now = "2026-12-28T09:00:03Z";
      inTheMiddle(place, theirs.startRun({ workId, seen: 1 }));
      yield* look;
      expect(yield* openOf(mine, workId)).toHaveLength(1);
      expect(yield* lines(mine, workId)).toEqual([
        "28 09:00 skipped: Run 1 was still at work, so no other one started.",
      ]);
    }),
  );

  withTwo(
    "when the clock starts one while the person starts one",
    Effect.fnUntraced(function* ({ place, mine, theirs, look }) {
      const workId = yield* scheduled(mine);
      place.clock.now = "2026-12-28T09:00:03Z";
      inTheMiddle(place, look);
      const refused = yield* Effect.flip(theirs.startRun({ workId, seen: 1 }));
      expect(refused.message).toBe("This work is running already.");
      expect(yield* openOf(mine, workId)).toHaveLength(1);
    }),
  );

  withTwo(
    "when the person presses Run in both",
    Effect.fnUntraced(function* ({ place, mine, theirs }) {
      yield* mine.saveProjectSetup({ projectId, setup });
      const { workId } = yield* createWork(mine);
      inTheMiddle(place, theirs.startRun({ workId, seen: 1 }));
      yield* Effect.flip(mine.startRun({ workId, seen: 1 }));
      expect(yield* openOf(mine, workId)).toHaveLength(1);
    }),
  );

  withTwo(
    "when the person starts a new path in one and a new run in the other",
    Effect.fnUntraced(function* ({ place, mine, theirs }) {
      const { workId, runId } = yield* finish(place, mine);
      const { events } = place.runs;
      let isFirst = true;
      const other = theirs.runAgain({ workId, seen: 1, number: 2 }).pipe(Effect.orDie);
      const before = Effect.gen(function* () {
        if (!isFirst || !(yield* IsNewPath)) return;
        isFirst = false;
        yield* other;
      });
      Object.assign(place.runs, {
        events: (id: string) => events(id).pipe(Stream.onStart(before)),
      });
      const from = { runId, stepId: "build", kind: "redo", note: "", by: null } as const;
      const branch = mine.branchFrom(from).pipe(Effect.provideService(IsNewPath, true));
      const refused = yield* Effect.flip(branch);
      expect(isFirst).toBe(false);
      expect(refused.message).toBe("This work is running already.");
      expect(yield* openOf(mine, workId)).toHaveLength(1);
    }),
  );
});
