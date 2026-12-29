// Which due times of a schedule are over at a moment. It only counts: nothing is read, saved or started.
import * as DateTime from "effect/DateTime";

/** How late a run may still start. After that the time was missed. */
export const LATEST_START = 600_000;
const EIGHT_DAYS = 8 * 86_400_000;
const MOST = 10_000;

/** Due times that nobody can start any more. */
export interface Missed {
  readonly count: number;
  readonly since: DateTime.Utc;
  readonly last: DateTime.Utc;
}

interface Due {
  /** The one that can start now. */
  readonly inTime: DateTime.Utc | null;
  readonly missed: Missed | null;
}

type Next = (after: DateTime.Utc) => DateTime.Utc | null;

/** Whether a run for this time may still start. */
export const isInTime = (due: DateTime.Utc, now: DateTime.Utc) =>
  now.epochMilliseconds - due.epochMilliseconds <= LATEST_START;

/**
 * The due times after one moment and until another. Two of them are at least an hour apart, so at most
 * one is in time. `count` stops at a number that nobody would read any more.
 */
export function dueTimes(
  next: Next,
  { after, now }: { readonly after: DateTime.Utc; readonly now: DateTime.Utc },
): Due {
  // No two are further apart than a week, so there is one after this.
  const near = now.epochMilliseconds - EIGHT_DAYS;
  let missed: Missed | null = null;
  let due = next(after);
  while (due !== null && due.epochMilliseconds <= now.epochMilliseconds) {
    if (isInTime(due, now)) return { inTime: due, missed };
    const { count, since }: Pick<Missed, "count" | "since"> = missed ?? { count: 0, since: due };
    missed = { count: Math.min(count + 1, MOST), since, last: due };
    // A clock can stand thousands of years ahead by mistake, and the server must not count until then.
    due = next(count + 1 < MOST ? due : DateTime.max(due, DateTime.makeUnsafe(near)));
  }
  return { inTime: null, missed };
}
