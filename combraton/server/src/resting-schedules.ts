// Which schedules need no closer look for now. The app looks every few seconds, also on a battery, and to
// read a whole drawing each time would cost far more than all the rest.
const MINUTE = 60_000;

interface Rest {
  /** All that it depends on in our own tables, as `scheduleMarks` gives it. */
  readonly mark: string;
  readonly lookedAt: number;
  /** Its next due time, or `Infinity` when there is none. */
  readonly until: number;
}

/** What a closer look found, by the id of the work. */
export type RestingSchedules = Map<string, Rest>;

/**
 * Whether nothing can be due, and nothing that the person agreed to can have changed. After a minute it
 * is looked at all the same, because the folder of the project is not in our own tables.
 */
export function isResting(rest: Rest | undefined, mark: string, now: number): boolean {
  if (rest === undefined || rest.mark !== mark || now < rest.lookedAt) return false;
  return now < Math.min(rest.until, rest.lookedAt + MINUTE);
}
