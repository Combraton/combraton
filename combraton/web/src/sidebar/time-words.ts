// How long ago something happened, as short as a row of the sidebar needs it.
const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

const thisYear = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const year = new Intl.DateTimeFormat("en-GB", { year: "numeric" });
const otherYear = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "now", "12 min", "2 h", "3 days", and the date from a week on. Empty for no real time. */
export function timeWords(at: string, now: number): string {
  const then = Date.parse(at);
  const ago = now - then;
  if (Number.isNaN(ago)) return "";
  if (ago < minute) return "now";
  if (ago < hour) return `${Math.floor(ago / minute)} min`;
  if (ago < day) return `${Math.floor(ago / hour)} h`;
  if (ago < 2 * day) return "1 day";
  if (ago < 7 * day) return `${Math.floor(ago / day)} days`;
  const sameYear = year.format(then) === year.format(now);
  return (sameYear ? thisYear : otherYear).format(then);
}
