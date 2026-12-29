// When a schedule is due, with the real rules for time and in zones that change to summer time.
import type { ScheduleTimes } from "@combraton/drawing/views";
import { AppClock } from "@combraton/server";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { TestClock } from "effect/testing";

import { layer as layerScheduler } from "../scheduling/Scheduler.ts";
import { ServerActivation } from "../serverActivation.ts";
import { layerAppClock, lookForZone, nextIn } from "./appClock.ts";

const at = (text: string) => DateTime.toUtc(DateTime.makeUnsafe(text));
const everyDay = [0, 1, 2, 3, 4, 5, 6];
const daily = (time: string, weekdays = everyDay): ScheduleTimes => ({
  kind: "days",
  at: time,
  weekdays,
});

/** The next due times after a moment, one after the other. */
const nextOnes = (
  zone: string,
  times: ScheduleTimes,
  { after, count, first = null }: { after: string; count: number; first?: string | null },
) => {
  const next = nextIn(DateTime.zoneMakeNamedUnsafe(zone));
  const found: string[] = [];
  let from = at(after);
  for (let index = 0; index < count; index += 1) {
    const one = next(times, from, first === null ? null : at(first));
    if (one === null) break;
    found.push(DateTime.formatIso(one));
    from = one;
  }
  return found;
};

describe("a time of day", () => {
  it("is that of this computer, on the chosen days only", () => {
    // Monday to Friday at 09:00 in India, from Thursday evening on.
    const weekdays = daily("09:00", [1, 2, 3, 4, 5]);
    expect(nextOnes("Asia/Kolkata", weekdays, { after: "2026-12-31T15:00:00Z", count: 2 })).toEqual(
      ["2027-01-01T03:30:00.000Z", "2027-01-04T03:30:00.000Z"],
    );
  });

  it("goes from the last day of February to the first of March, also in a leap year", () => {
    const days = daily("09:00");
    expect(nextOnes("UTC", days, { after: "2027-02-27T10:00:00Z", count: 2 })).toEqual([
      "2027-02-28T09:00:00.000Z",
      "2027-03-01T09:00:00.000Z",
    ]);
    expect(nextOnes("UTC", days, { after: "2028-02-28T10:00:00Z", count: 2 })).toEqual([
      "2028-02-29T09:00:00.000Z",
      "2028-03-01T09:00:00.000Z",
    ]);
  });

  it("comes once in the night in which the clock shows it twice", () => {
    // In Berlin 02:30 comes at 00:30 UTC and again at 01:30 UTC on 25 October 2026.
    expect(
      nextOnes("Europe/Berlin", daily("02:30"), { after: "2026-10-24T12:00:00Z", count: 2 }),
    ).toEqual(["2026-10-25T00:30:00.000Z", "2026-10-26T01:30:00.000Z"]);
  });

  it("comes one hour later in the night in which the clock leaves it out", () => {
    // In Berlin the clock goes from 02:00 to 03:00 on 28 March 2027. So 02:30 is 03:30 there.
    expect(
      nextOnes("Europe/Berlin", daily("02:30"), { after: "2027-03-27T12:00:00Z", count: 2 }),
    ).toEqual(["2027-03-28T01:30:00.000Z", "2027-03-29T00:30:00.000Z"]);
  });
});

describe("every few hours", () => {
  const every = { kind: "hours", every: 4, firstAt: "18:00" } as const;

  it("begins at the next time with this hour", () => {
    expect(nextOnes("Asia/Kolkata", every, { after: "2026-12-29T10:00:00Z", count: 1 })).toEqual([
      "2026-12-29T12:30:00.000Z",
    ]);
    expect(nextOnes("Asia/Kolkata", every, { after: "2026-12-29T12:30:00Z", count: 1 })).toEqual([
      "2026-12-30T12:30:00.000Z",
    ]);
  });

  it("goes on from there, over the night and over summer time, however late somebody looks", () => {
    const first = "2027-03-27T17:00:00Z";
    expect(
      nextOnes("Europe/Berlin", every, { after: "2027-03-27T17:00:09Z", count: 3, first }),
    ).toEqual(["2027-03-27T21:00:00.000Z", "2027-03-28T01:00:00.000Z", "2027-03-28T05:00:00.000Z"]);
  });
});

describe("the time zone of the computer", () => {
  /** Variables that note when one is removed. That is what lets Node look for the zone again. */
  const noting = (variables: Record<string, string | undefined>) => {
    const removed: (string | symbol)[] = [];
    const env = new Proxy(variables, {
      deleteProperty: (all, name) => {
        removed.push(name);
        return Reflect.deleteProperty(all, name);
      },
    });
    return { env, removed };
  };

  it("is looked for again when no variable sets it", () => {
    const { env, removed } = noting({});
    lookForZone(env);
    expect(removed).toEqual(["TZ"]);
  });

  it("stays the one that a variable sets", () => {
    const { env, removed } = noting({ TZ: "Asia/Tokyo" });
    lookForZone(env);
    expect(removed).toEqual([]);
  });
});

describe("the clock", () => {
  it.effect("looks for the first time only when the app has gone on with what was open", () =>
    Effect.gen(function* () {
      const ready = yield* Deferred.make<void>();
      const looked = yield* Deferred.make<void>();
      const layerClock = layerAppClock.pipe(
        Layer.provide(layerScheduler),
        Layer.provide(Layer.succeed(ServerActivation, Deferred.await(ready))),
      );
      yield* Effect.gen(function* () {
        const clock = yield* AppClock;
        yield* clock.everyFewSeconds(Deferred.succeed(looked, undefined).pipe(Effect.asVoid));
        yield* TestClock.adjust("1 minute");
        expect(yield* Deferred.isDone(looked)).toBe(false);
        yield* Deferred.succeed(ready, undefined);
        yield* Deferred.await(looked);
        expect(yield* clock.zone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
      }).pipe(Effect.provide(layerClock));
    }).pipe(Effect.scoped),
  );
});
