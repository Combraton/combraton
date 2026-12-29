// A clock that a test turns by hand, in a place without summer time. The app's own has the real rules.
import type { ScheduleTimes } from "@combraton/drawing/views";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { AppClock } from "../src/index.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The first due time after a moment. */
export const nextInUtc = (
  times: ScheduleTimes,
  after: DateTime.Utc,
  first: DateTime.Utc | null,
): DateTime.Utc | null => {
  const from = after.epochMilliseconds;
  if (times.kind === "hours" && first !== null) {
    const since = from - first.epochMilliseconds;
    const every = times.every * HOUR;
    return since < 0 ? first : DateTime.makeUnsafe(from + every - (since % every));
  }
  const [hour = 0, minute = 0] = (times.kind === "days" ? times.at : times.firstAt)
    .split(":")
    .map(Number);
  const midnight = from - (from % DAY);
  for (let day = 0; day <= 7; day += 1) {
    const found = DateTime.makeUnsafe(midnight + day * DAY + hour * HOUR + minute * 60_000);
    const isDay =
      times.kind === "hours" || times.weekdays.includes(DateTime.toParts(found).weekDay);
    if (isDay && found.epochMilliseconds > from) return found;
  }
  return null;
};

/** What a test does with the clock of its server. */
export interface FakeClock {
  /** What the clock on the wall shows, as "2026-12-28T09:00:00Z". */
  now: string;
  zone: string;
  /** Lets the server look at the clock once, as it does every few seconds. */
  look: Effect.Effect<void>;
}

/** Monday, 28 December 2026, in the morning. */
export const makeClock = (): FakeClock => ({
  now: "2026-12-28T08:00:00Z",
  zone: "UTC",
  look: Effect.void,
});

const hoursAhead: Readonly<Record<string, number>> = { "Asia/Tokyo": 9 };

/** The same on a computer in this zone. "hours" are counted from a moment, and so in no zone. */
const nextInZone = (zone: string): typeof nextInUtc => {
  const ahead = (hoursAhead[zone] ?? 0) * HOUR;
  const move = (moment: DateTime.Utc, by: number) =>
    DateTime.makeUnsafe(moment.epochMilliseconds + by);
  return (times, after, first) => {
    if (times.kind === "hours" && first !== null) return nextInUtc(times, after, first);
    const found = nextInUtc(times, move(after, ahead), first);
    return found && move(found, -ahead);
  };
};

/** The clock of the app, turned by the test. It ticks only when the test says so. */
export const layerClockOf = (clock: FakeClock) =>
  Layer.succeed(AppClock, {
    now: Effect.sync(() => DateTime.toUtc(DateTime.makeUnsafe(clock.now))),
    zone: Effect.sync(() => clock.zone),
    next: (times, after, first) => nextInZone(clock.zone)(times, after, first),
    everyFewSeconds: (look) =>
      Effect.sync(() => {
        clock.look = look;
      }),
  });
