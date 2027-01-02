// Due times that nobody could use: the computer slept, the app was closed, the clock was turned.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { onServer } from "./more-runs.ts";
import { inDatabase } from "./old-folders.ts";
import { everyHour, lastRun, lines, lookAt, runsOf, scheduled, scheduleNow } from "./schedules.ts";
import { lastStart } from "./second-path.ts";
import { makeTestPlace, runStateIs, type TestPlace, watchUntil } from "./testkit.ts";

const slept = "This computer slept, or its clock was put forward.";
const closed = "Combraton was not running.";

const inPlace = <E>(name: string, work: (place: TestPlace) => Effect.Effect<void, E>) =>
  it.live(name, () =>
    Effect.flatMap(makeTestPlace, work).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

describe("the computer slept", () => {
  onServer(
    "over three due times: one line says three, and nothing starts too late",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server, everyHour);
      yield* lookAt(place, "28 08:59:58");
      yield* lookAt(place, "28 11:30");
      expect(yield* lines(server, workId)).toEqual([`28 11:00 missed x3: ${slept}`]);
      expect((yield* scheduleNow(server, workId)).lastTimes[0]?.since).toBe(
        "2026-12-28T09:00:00.000Z",
      );
      yield* lastRun(server, workId, 0);
    }),
  );

  onServer(
    "and woke up a few minutes after the last one: only that one starts, and says that it is late",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server, everyHour);
      yield* lookAt(place, "28 11:07:30");
      yield* lastRun(server, workId, 1);
      expect(yield* lines(server, workId)).toEqual([
        "28 11:00 started: It started 7 minutes late.",
        `28 10:00 missed x2: ${slept}`,
      ]);
    }),
  );
});

describe("the app was closed", () => {
  inPlace(
    "for a week: one line says so, and nothing is made up for",
    Effect.fnUntraced(function* (place) {
      place.clock.now = "2026-12-20T08:00:00Z";
      const workId = yield* place.whileOpen((server) => scheduled(server));
      place.clock.now = "2026-12-27T10:00:00Z";
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* place.clock.look;
          expect(yield* lines(server, workId)).toEqual([`27 09:00 missed x8: ${closed}`]);
          expect(yield* scheduleNow(server, workId)).toMatchObject({
            paused: null,
            nextAt: "2026-12-28T09:00:00.000Z",
          });
          yield* lastRun(server, workId, 0);
        }),
      );
    }),
  );

  inPlace(
    "between the due time and the start: the run is made once, also when it was saved already",
    Effect.fnUntraced(function* (place) {
      const { create } = place.folders;
      const workId = yield* place.whileOpen((server) => scheduled(server));
      // The app is gone before the folder of the run is ready, and the runner has not heard of it.
      Object.assign(place.folders, { create: () => Effect.never });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* lookAt(place, "28 09:00:03");
          yield* lastRun(server, workId, 1);
        }),
      );
      Object.assign(place.folders, { create });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* lookAt(place, "28 09:01");
          const runId = yield* lastRun(server, workId, 1);
          yield* lastStart(place, runId);
          yield* watchUntil(server, workId, runStateIs("running"));
        }),
      );
      const starts = (yield* place.runner.orders).filter(({ order }) => order === "start");
      expect(starts).toHaveLength(1);
    }),
  );

  inPlace(
    "right before the run was saved: it starts when the app is back within ten minutes",
    Effect.fnUntraced(function* (place) {
      const { inspect } = place.folders;
      const workId = yield* place.whileOpen((server) => scheduled(server));
      Object.assign(place.folders, { inspect: () => Effect.never });
      place.clock.now = "2026-12-28T09:00:03Z";
      yield* place.whileOpen(() =>
        place.clock.look.pipe(Effect.timeoutOption("300 millis"), Effect.asVoid),
      );
      Object.assign(place.folders, { inspect });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* lastRun(server, workId, 0);
          yield* lookAt(place, "28 09:05");
          yield* lastRun(server, workId, 1);
        }),
      );
    }),
  );
});

describe("two servers on the same data", () => {
  inPlace(
    "look at the same moment, and only one of them starts the run",
    Effect.fnUntraced(function* (place) {
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const workId = yield* scheduled(server);
          const mine = place.clock.look;
          yield* place.whileOpen(
            Effect.fnUntraced(function* (other) {
              const theirs = place.clock.look;
              expect(theirs).not.toBe(mine);
              place.clock.now = "2026-12-28T09:00:03Z";
              yield* Effect.all([mine, theirs], { concurrency: 2 });
              yield* Effect.all([theirs, mine], { concurrency: 2 });
              yield* lastRun(other, workId, 1);
              yield* lastStart(place, yield* lastRun(server, workId, 1));
              expect(yield* lines(server, workId)).toEqual([
                "28 09:00 started: It started in time.",
              ]);
            }),
          );
        }),
      );
      const starts = (yield* place.runner.orders).filter(({ order }) => order === "start");
      expect(starts).toHaveLength(1);
    }),
  );
});

describe("the clock was turned", () => {
  onServer(
    "back: a time that comes again does not start a second run",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      yield* lookAt(place, "28 09:00:03");
      const runId = yield* lastRun(server, workId, 1);
      yield* server.endRun({ runId });
      yield* inDatabase(place, (sql) => sql`UPDATE runs SET ended_at = started_at`);
      yield* lookAt(place, "28 08:30");
      yield* lookAt(place, "28 09:00:03");
      yield* lastRun(server, workId, 1);
      expect(yield* lines(server, workId)).toEqual(["28 09:00 started: It started in time."]);
      yield* lookAt(place, "29 09:00:03");
      yield* lastRun(server, workId, 2);
    }),
  );

  onServer(
    "forward by two days and back again: what comes after all was not missed",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      yield* lookAt(place, "30 12:00");
      expect(yield* lines(server, workId)).toEqual([`30 09:00 missed x3: ${slept}`]);
      yield* lookAt(place, "28 08:10");
      yield* lookAt(place, "28 08:10:05");
      expect(yield* scheduleNow(server, workId)).toMatchObject({
        lastTimes: [],
        nextAt: "2026-12-28T09:00:00.000Z",
      });
      yield* lookAt(place, "28 09:00:03");
      yield* lastRun(server, workId, 1);
    }),
  );

  onServer(
    "to another time zone: the page shows the new one",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      place.clock.zone = "Asia/Kolkata";
      yield* place.clock.look;
      expect((yield* scheduleNow(server, workId)).zone).toBe("Asia/Kolkata");
      expect(yield* runsOf(server, workId)).toEqual([]);
    }),
  );
});

describe("one project does not answer", () => {
  onServer(
    "and the others still start in time",
    Effect.fnUntraced(function* (place, server) {
      const { inspect } = place.folders;
      const slow = yield* scheduled(server);
      const other = yield* scheduled(server);
      let asked = 0;
      Object.assign(place.folders, {
        inspect: (folder: string) => {
          asked += 1;
          return asked === 1 ? Effect.never : inspect(folder);
        },
      });
      yield* lookAt(place, "28 09:00:03");
      const counts = yield* Effect.forEach([slow, other], (workId) =>
        Effect.map(runsOf(server, workId), (runs) => runs.length),
      );
      expect(counts.toSorted()).toEqual([0, 1]);
    }),
  );
});
