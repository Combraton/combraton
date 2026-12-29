import type { ScheduleTimes } from "@combraton/drawing/views";
import * as Context from "effect/Context";
import type * as DateTime from "effect/DateTime";
import type * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";

/**
 * The clock of the app and its rules for time, so that a schedule of ours and a scheduled chat mean the
 * same by "every day at 09:00". The app's server provides it.
 */
export class AppClock extends Context.Service<
  AppClock,
  {
    readonly now: Effect.Effect<DateTime.Utc>;
    /** The time zone of this computer, such as "Asia/Kolkata". */
    readonly zone: Effect.Effect<string>;
    /**
     * The first due time after a moment, or `null` when there is none. "hours" are counted from
     * `first`. Without it the answer is that first time itself.
     */
    readonly next: (
      times: ScheduleTimes,
      after: DateTime.Utc,
      first: DateTime.Utc | null,
    ) => DateTime.Utc | null;
    /** Does this again and again, once the app has gone on with what was open, and never twice at once. */
    readonly everyFewSeconds: (
      look: Effect.Effect<void>,
    ) => Effect.Effect<void, never, Scope.Scope>;
  }
>()("@combraton/server/app-clock/AppClock") {}
