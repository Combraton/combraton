// A schedule whose saved time cannot be read starts nothing. A new yes heals it, and nothing that was due
// before that yes starts.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";

import { inDatabase } from "./old-folders.ts";
import {
  atNine,
  everyHour,
  lastRun,
  lines,
  lookAt,
  runsOf,
  scheduled,
  scheduleNow,
  switchOn,
} from "./schedules.ts";
import { makeTestPlace } from "./testkit.ts";

const daily = { times: atNine, column: "handled_until", next: "2026-12-31T09:00:00.000Z" };
// Counted anew: without a first time that can be read, the next nine o'clock is the first.
const hourly = { times: everyHour, column: "first_at", next: "2026-12-31T09:00:00.000Z" };
// Its first time can be read, so it goes on with its hours.
const counted = { times: everyHour, column: "handled_until", next: "2026-12-30T11:00:00.000Z" };

const broken = Effect.fnUntraced(function* ({ times, column }: typeof daily | typeof hourly) {
  const place = yield* makeTestPlace;
  const workId = yield* place.whileOpen((server) => scheduled(server, times));
  yield* inDatabase(place, (sql) => sql`UPDATE schedules SET ${sql(column)} = 'soon'`);
  return { place, workId };
});

describe("a schedule whose saved time cannot be read", () => {
  it.live.each([
    { ...daily, way: "a new yes" },
    { ...hourly, way: "a new yes" },
    { ...counted, way: "a new yes" },
    { ...daily, way: "a pause and a yes" },
    { ...hourly, way: "a pause and a yes" },
    { ...counted, way: "a pause and a yes" },
  ])("is healed by $way, and nothing from before starts: $column, $times.kind", (each) =>
    Effect.gen(function* () {
      const { place, workId } = yield* broken(each);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* lookAt(place, "30 10:30");
          if (each.way === "a pause and a yes") yield* server.pauseSchedule({ workId });
          yield* switchOn(server, workId, each.times);
          expect(yield* scheduleNow(server, workId)).toMatchObject({
            nextAt: each.next,
            paused: null,
          });
          yield* lookAt(place, "30 10:30:05");
          expect(yield* runsOf(server, workId)).toEqual([]);
          expect(yield* lines(server, workId)).toEqual([]);
          yield* lookAt(place, `${each.next.slice(8, 10)} ${each.next.slice(11, 16)}`);
          yield* lastRun(server, workId, 1);
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.live.each([daily, hourly])("starts nothing, and the log says so once: $column", (each) => {
    const warnings: string[] = [];
    const logger = Logger.make(({ message, logLevel }) => {
      if (logLevel === "Warn") warnings.push(String(message));
    });
    return Effect.gen(function* () {
      const { place, workId } = yield* broken(each);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          for (const time of ["28 09:00", "28 09:00:05", "28 09:02", "28 10:00", "29 09:00"]) {
            yield* lookAt(place, time);
          }
          expect(yield* runsOf(server, workId)).toEqual([]);
        }),
      );
      expect(warnings.filter((said) => said.startsWith("A schedule "))).toHaveLength(1);
    }).pipe(Effect.scoped, Effect.provide(Layer.merge(NodeServices.layer, Logger.layer([logger]))));
  });
});
