// How long a run may work that a schedule started, and what the pages say of one that was ended for it.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { scheduleText } from "../src/schedule-text.ts";
import { answers, asks, proved, started } from "./examples.ts";
import { onServer } from "./more-runs.ts";
import {
  atNine,
  lastRun,
  lines,
  lookAt,
  runsOf,
  scheduled,
  scheduleNow,
  switchOn,
} from "./schedules.ts";
import { lastStart } from "./second-path.ts";
import { makeTestPlace, pushAll, runStateIs, type TestPlace, watchUntil } from "./testkit.ts";

/** How often the server asked the runner to end a run. */
const endsOf = ({ runner }: TestPlace) =>
  Effect.map(runner.orders, (all) => all.filter(({ order }) => order === "endRun").length);

/** Lets the server look once a minute, from this minute after nine until another. */
const minutes = Effect.fnUntraced(function* (place: TestPlace, from: number, until: number) {
  for (let minute = from; minute <= until; minute += 1) {
    yield* lookAt(place, `28 09:${String(minute).padStart(2, "0")}`);
  }
});

/** A run that began at nine and may work for five minutes, with its first step at work. */
const begun = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  const workId = yield* scheduled(server, atNine, 5);
  yield* lookAt(place, "28 09:00");
  const { runId } = yield* lastStart(place, yield* lastRun(server, workId, 1));
  yield* pushAll(place, runId, [started("build")]);
  yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[0]?.state === "working");
  return { workId, runId };
});

describe("the limit of a scheduled run", () => {
  onServer(
    "ends it after so many minutes of work, and says that nobody pressed anything",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* begun(place, server);
      yield* minutes(place, 1, 4);
      expect(yield* endsOf(place)).toBe(0);
      yield* minutes(place, 5, 5);
      expect(yield* endsOf(place)).toBe(1);
      yield* pushAll(place, runId, [{ type: "ended" }]);
      const { runs } = yield* watchUntil(server, workId, runStateIs("ended"));
      expect(runs[0]?.now).toBe("After 5 minutes of work the schedule ended this run.");
      expect((yield* runsOf(server, workId))[0]?.paths[0]?.line).toBe(
        "After 5 minutes of work it was ended while “Mend the login” was at work.",
      );
      expect(yield* lines(server, workId)).toEqual([
        "28 09:00 stoppedAtLimit: It started in time. After 5 minutes of work it was ended.",
      ]);
      const { lines: log } = yield* server.runLog({ runId });
      expect(log.at(-1)?.event).toEqual({ type: "ended", atLimit: 5 });
      // The next time comes as if nothing had been.
      expect((yield* scheduleNow(server, workId)).nextAt).toBe("2026-12-29T09:00:00.000Z");
    }),
  );

  onServer(
    "does not count the time in which it only waits for the person",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* begun(place, server);
      yield* minutes(place, 1, 2);
      yield* pushAll(place, runId, [...proved.slice(1), started("decide"), asks]);
      yield* watchUntil(server, workId, runStateIs("needsYou"));
      yield* minutes(place, 3, 50);
      expect(yield* endsOf(place)).toBe(0);
      yield* pushAll(place, runId, [answers(0)]);
      yield* watchUntil(server, workId, runStateIs("running"));
      yield* minutes(place, 51, 52);
      expect(yield* endsOf(place)).toBe(0);
      yield* minutes(place, 53, 53);
      expect(yield* endsOf(place)).toBe(1);
    }),
  );

  onServer(
    "does not count the hours in which the computer slept",
    Effect.fnUntraced(function* (place, server) {
      yield* begun(place, server);
      yield* lookAt(place, "28 17:00");
      expect(yield* endsOf(place)).toBe(0);
    }),
  );

  onServer(
    "is told as the open run has it, also when the schedule has another one by now",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* begun(place, server);
      expect(yield* scheduleNow(server, workId)).toMatchObject({ minutes: 5, openRunMinutes: 5 });
      yield* switchOn(server, workId, atNine, 60);
      const changed = yield* scheduleNow(server, workId);
      expect(changed).toMatchObject({ minutes: 60, openRunMinutes: 5 });
      // The agent in the chat about the workflow is told the same.
      const told = scheduleText(changed);
      expect(told).toContain("The run that is open now may work for 5 minutes.");
      yield* minutes(place, 1, 5);
      expect(yield* endsOf(place)).toBe(1);
      yield* pushAll(place, runId, [{ type: "ended" }]);
      yield* watchUntil(server, workId, runStateIs("ended"));
      expect(yield* scheduleNow(server, workId)).not.toHaveProperty("openRunMinutes");
      // The person's own run has none.
      const other = yield* scheduled(server);
      yield* server.startRun({ workId: other, seen: 1 });
      expect(yield* scheduleNow(server, other)).not.toHaveProperty("openRunMinutes");
    }),
  );

  onServer(
    "holds also after the schedule is removed, and never for the person's own run",
    Effect.fnUntraced(function* (place, server) {
      const { workId } = yield* begun(place, server);
      yield* server.removeSchedule({ workId });
      const other = yield* scheduled(server, atNine, 1);
      const own = yield* server.startRun({ workId: other, seen: 1 });
      yield* lastStart(place, own.runId);
      yield* minutes(place, 1, 9);
      const ended = (yield* place.runner.orders).flatMap((one) =>
        one.order === "endRun" ? [one.input] : [],
      );
      expect(ended).not.toContain(own.runId);
      expect(ended.length).toBeGreaterThan(0);
    }),
  );

  it.live("goes on counting where it was when the app is opened again", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen((server) =>
        Effect.andThen(begun(place, server), minutes(place, 1, 3)),
      );
      yield* place.whileOpen(() => minutes(place, 30, 31));
      expect(yield* endsOf(place)).toBe(0);
      yield* place.whileOpen(() => minutes(place, 40, 41));
      expect(yield* endsOf(place)).toBe(1);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
