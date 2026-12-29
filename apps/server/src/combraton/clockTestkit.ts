// The clock of the app as a test turns it by hand. It ticks only when the test says so.
import { AppClock } from "@combraton/server";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { nextIn } from "./appClock.ts";

/** What a test does with the clock of its app. */
export interface TurnedClock {
  now: DateTime.Utc;
  /** Lets our server look at the clock once, as it does every few seconds. */
  look: Effect.Effect<void>;
}

/** Monday, 28 December 2026, in the morning, in a place without summer time. */
export const makeTurnedClock = (): TurnedClock => ({
  now: DateTime.toUtc(DateTime.makeUnsafe("2026-12-28T08:00:00Z")),
  look: Effect.void,
});

/** Gives our server this clock. */
export const layerTurnedClock = (clock: TurnedClock) =>
  Layer.succeed(AppClock, {
    now: Effect.sync(() => clock.now),
    zone: Effect.succeed("UTC"),
    next: nextIn(DateTime.zoneMakeNamedUnsafe("UTC")),
    everyFewSeconds: Effect.fnUntraced(function* (look) {
      yield* Effect.sync(() => {
        clock.look = look;
      });
    }),
  });
