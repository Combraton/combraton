// oxlint-disable effecttsgo/global-date -- Screen code with no Effect runtime.
// When something was said in the chat of a workflow.

/** The clock and, for any other day than today, the day. `null` for no real time. */
function partsOf(at: string, now: number, timeZone?: string) {
  const time = Date.parse(at);
  if (Number.isNaN(time)) return null;
  const zone = timeZone === undefined ? {} : { timeZone };
  const clock = { hour: "2-digit", minute: "2-digit", ...zone } as const;
  const date = { day: "numeric", month: "short", ...zone } as const;
  const day = (one: number) => new Date(one).toLocaleDateString("en-GB", date);
  const said = new Date(time).toLocaleTimeString("en-GB", clock);
  const isToday = day(time) === day(now) && Math.abs(now - time) < 48 * 3_600_000;
  return { clock: said, day: isToday ? null : day(time) };
}

/**
 * "10:37" for today, and with its day for any other: "24 Dec, 10:37". Empty for no real time. The day is
 * that of the person's own calendar, or of `timeZone`.
 */
export function timeOf(at: string, now: number, timeZone?: string): string {
  const parts = partsOf(at, now, timeZone);
  if (parts === null) return "";
  return parts.day === null ? parts.clock : `${parts.day}, ${parts.clock}`;
}

/** The same where there is little room: "10:37" for today, and only the day for any other. */
export function timeOrDay(at: string, now: number, timeZone?: string): string {
  const parts = partsOf(at, now, timeZone);
  return parts?.day ?? parts?.clock ?? "";
}
