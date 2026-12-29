// Why a due time was missed: it says what happened, and never that the computer slept when it did not.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { onServer } from "./more-runs.ts";
import { atNine, everyHour, lastRun, lines, lookAt, scheduled, scheduleNow } from "./schedules.ts";
import { makeTestPlace, type TestPlace } from "./testkit.ts";

const slept = "This computer slept, or its clock was put forward.";
const tooLate = "Combraton could not start it in time.";
const inTokyo =
  "The time zone of this computer is Asia/Tokyo now, and there it was too late to start this.";

/** A look that does not wait for a project which does not answer. */
const lookShortly = (place: TestPlace, time: string) =>
  lookAt(place, time).pipe(Effect.timeoutOption("100 millis"));

/** The project does not answer until somebody opens the gate. */
const hang = Effect.fnUntraced(function* ({ folders }: TestPlace) {
  const { inspect } = folders;
  const gate = yield* Deferred.make<void>();
  Object.assign(folders, {
    inspect: (folder: string) => Effect.andThen(Deferred.await(gate), inspect(folder)),
  });
  return { open: Deferred.succeed(gate, undefined) };
});

/** Opens a server two times on the same data, as two starts of the app. */
const twice = <E>(
  name: string,
  first: (place: TestPlace, server: Handlers) => Effect.Effect<string, E>,
  then: (place: TestPlace, server: Handlers, workId: string) => Effect.Effect<void, E>,
) =>
  it.live(name, () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const workId = yield* place.whileOpen((server) => first(place, server));
      yield* place.whileOpen((server) => then(place, server, workId));
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

describe("the computer is in another time zone now", () => {
  onServer(
    "a time that is over only there is not told as slept through",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      yield* lookAt(place, "28 09:30");
      yield* lookAt(place, "29 02:59:55");
      place.clock.zone = "Asia/Tokyo";
      yield* lookAt(place, "29 03:00");
      expect((yield* lines(server, workId))[0]).toBe(`29 00:00 missed: ${inTokyo}`);
      expect(yield* scheduleNow(server, workId)).toMatchObject({
        zone: "Asia/Tokyo",
        nextAt: "2026-12-30T00:00:00.000Z",
      });
      // Said once. A sleep after that is a sleep.
      yield* lookAt(place, "29 03:00:05");
      yield* lookAt(place, "30 05:00");
      expect((yield* lines(server, workId))[0]).toBe(`30 00:00 missed: ${slept}`);
    }),
  );

  twice(
    "also when it was changed while the app was closed",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      yield* lookAt(place, "28 23:00");
      return workId;
    }),
    Effect.fnUntraced(function* (place, server, workId) {
      place.clock.zone = "Asia/Tokyo";
      yield* lookAt(place, "29 03:00");
      expect((yield* lines(server, workId))[0]).toBe(`29 00:00 missed: ${inTokyo}`);
    }),
  );

  onServer(
    "times that are counted in hours are the same everywhere",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server, everyHour);
      yield* lookAt(place, "28 08:59");
      place.clock.zone = "Asia/Tokyo";
      yield* lookAt(place, "28 11:30");
      expect(yield* lines(server, workId)).toEqual([`28 11:00 missed x3: ${slept}`]);
    }),
  );
});

describe("the project did not answer", () => {
  onServer(
    "the times that were held back are not told as slept through",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server, everyHour);
      const gate = yield* hang(place);
      for (const time of ["09:00:03", "09:59:50", "10:00:03", "10:59:50", "11:00:03", "11:20"]) {
        yield* lookShortly(place, `28 ${time}`);
      }
      yield* gate.open;
      yield* lookAt(place, "28 11:20:05");
      yield* lookAt(place, "28 11:20:10");
      expect(yield* lines(server, workId)).toEqual([
        `28 11:00 missed x2: ${tooLate}`,
        "28 09:00 refused: The computer took too long to start it.",
      ]);
      yield* lastRun(server, workId, 0);
    }),
  );

  twice(
    "and the app was closed meanwhile: it was running at that time",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server, atNine);
      yield* hang(place);
      yield* lookShortly(place, "28 09:00:03");
      return workId;
    }),
    Effect.fnUntraced(function* (place, server, workId) {
      yield* lookAt(place, "28 09:30");
      expect(yield* lines(server, workId)).toEqual([`28 09:00 missed: ${tooLate}`]);
    }),
  );
});
