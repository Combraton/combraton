/** A saved time in milliseconds, or `null` where it is empty or cannot be read. */
export function momentOf(at: string | null | undefined): number | null {
  const moment = Date.parse(at ?? "");
  return Number.isNaN(moment) ? null : moment;
}

/** How long it was from one time to another, or `null` where one of them is not known. */
export function tookBetween(
  from: string | null | undefined,
  to: string | number | null | undefined,
): number | null {
  const [begin, end] = [momentOf(from), typeof to === "number" ? to : momentOf(to)];
  return begin === null || end === null ? null : Math.max(0, end - begin);
}

/** "12s", "3m", "3m 5s" or "1h 4m". */
export function duration(milliseconds: number): string {
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return seconds % 60 === 0 ? `${minutes}m` : `${minutes}m ${seconds % 60}s`;
}
