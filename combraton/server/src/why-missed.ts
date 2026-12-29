// Why nobody could use a due time, in one sentence that is true of all that were missed with it.
import type * as DateTime from "effect/DateTime";

import type { Missed } from "./due-times.ts";
import type { ScheduleRecord } from "./schedule-records.ts";
import { momentOf } from "./schedule-view.ts";

/** What the look at the clock knows of the time before it. */
export interface Before {
  /** When the app was started. */
  readonly openSince: DateTime.Utc;
  /** The last time in which nobody looked at the clock for more than a minute. */
  readonly gap: { readonly from: DateTime.Utc; readonly until: DateTime.Utc } | null;
}

/** Says why these were missed. `zone` is the time zone of this computer now. */
export function whyMissed(
  { since, last }: Missed,
  { times, zone: zoneBefore, handledUntil }: ScheduleRecord,
  { openSince, gap, zone }: Before & { readonly zone: string },
): string {
  // In the zone of before they may never have been due. "hours" are counted from a moment instead.
  if (times.kind === "days" && zone !== zoneBefore) {
    return `The time zone of this computer is ${zone} now, and there it was too late to start this.`;
  }
  const first = since.epochMilliseconds;
  // It is put right before a time that is tried, so the app was open then.
  const wasTried = first - momentOf(handledUntil).epochMilliseconds === 1;
  if (!wasTried && first < openSince.epochMilliseconds) return "Combraton was not running.";
  const nobodyLooked =
    gap !== null &&
    gap.from.epochMilliseconds < first &&
    last.epochMilliseconds <= gap.until.epochMilliseconds;
  if (!wasTried && nobodyLooked) return "This computer slept, or its clock was put forward.";
  return "Combraton could not start it in time.";
}
