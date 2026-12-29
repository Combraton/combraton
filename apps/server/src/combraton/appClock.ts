// The app's own clock and its rules for time, for the schedules of our work. Upstream's scheduled chats
// use the same two, so both start at the same moment for the same words.
import { AppClock } from "@combraton/server";
import type { ScheduledTaskSchedule } from "@combraton-base/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { nextScheduledRunAt } from "../scheduledTasks/Schedule.ts";
import { Scheduler } from "../scheduling/Scheduler.ts";
import { ServerActivation } from "../serverActivation.ts";

const HOUR = 3_600_000;

const atTime = (timeOfDay: string, weekdays: readonly number[] = []): ScheduledTaskSchedule => ({
  type: "fixed_time",
  timeOfDay,
  weekdays: [...weekdays],
});

/** The first due time after a moment, for a computer in this time zone. */
export const nextIn =
  (zone: DateTime.TimeZone): AppClock["Service"]["next"] =>
  (times, after, first) => {
    const from = DateTime.setZone(after, zone);
    const next = (schedule: ScheduledTaskSchedule, due?: DateTime.Utc) => {
      const found = nextScheduledRunAt(schedule, from, due);
      return found === null ? null : DateTime.toUtc(found);
    };
    if (times.kind === "days") return next(atTime(times.at, times.weekdays));
    if (first === null) return next(atTime(times.firstAt));
    return next({ type: "interval", everyMs: times.every * HOUR }, first);
  };

/**
 * Node keeps the time zone that the computer had when the app was started. It looks for it again when
 * this variable is removed, also when there was none. A zone that was set by it stays. On Windows Node
 * does not look, so there a new zone holds only after the next start.
 */
export const lookForZone = (env: Record<string, string | undefined> = process.env) => {
  if (env.TZ === undefined) delete env.TZ;
};

// Asked each time, because the person can travel.
const localZone = Effect.sync(DateTime.zoneMakeLocal);

/** Gives our server the clock of the app. */
export const layerAppClock = Layer.effect(
  AppClock,
  Effect.gen(function* () {
    const scheduler = yield* Scheduler;
    // Whoever asks for a look may not know what it has to wait for.
    const activation = yield* ServerActivation;
    return AppClock.of({
      now: DateTime.now,
      zone: Effect.map(localZone, DateTime.zoneToString),
      next: (times, after, first) => nextIn(DateTime.zoneMakeLocal())(times, after, first),
      everyFewSeconds: Effect.fnUntraced(function* (look) {
        yield* scheduler
          .register(
            "workflows on a schedule",
            Effect.andThen(
              Effect.sync(() => lookForZone()),
              look,
            ),
          )
          .pipe(Effect.provideService(ServerActivation, activation));
      }),
    });
  }),
);
