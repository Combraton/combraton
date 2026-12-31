// What our screens say about a schedule. A person reads these words before a computer starts something
// without them, so each one has to be true where the reader sits.
import { listed } from "@combraton/drawing";
import type { ScheduleTimes, ScheduleView } from "@combraton/drawing/views";

import { counted } from "../receipt/words.ts";
import { momentOf } from "../step/times.ts";
import { isMondayToFriday } from "./when.ts";

/**
 * Where Combraton runs, seen from the page. In the Mac app it goes on without a window, and in the app
 * on other systems it ends with the last one. "elsewhere" also where the page does not know it.
 */
export type RunsIn = "macApp" | "app" | "thisComputer" | "elsewhere";

/** The days of the week, by their numbers. */
export const dayNames = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** The numbers of the days, as a week begins here. */
export const daysInOrder = [1, 2, 3, 4, 5, 6, 0] as const;

function daysWords(weekdays: readonly number[]): string {
  if (isMondayToFriday(weekdays)) return "weekday";
  const days = daysInOrder.filter((day) => weekdays.includes(day));
  return days.length === 7 ? "day" : listed(days.map((day) => dayNames[day]));
}

/** "Every weekday at 09:00". */
export function timesWords(times: ScheduleTimes): string {
  if (times.kind === "days") return `Every ${daysWords(times.weekdays)} at ${times.at}`;
  return times.every === 1 ? "Every hour" : `Every ${times.every} hours`;
}

// A moment as the clock and the calendar on the wall show it in a zone.
function wallOf(at: number, timeZone: string) {
  const words = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(words.formatToParts(at).map(({ type, value }) => [type, value]));
  const { weekday, day, month, year, hour, minute } = parts;
  return {
    clock: `${hour}:${minute}`,
    weekday,
    date: `${day} ${month}`,
    // Days are counted, and a day of a change of the clock has no 24 hours.
    dayNumber: Date.parse(`${day} ${month} ${year} 00:00 UTC`) / 86_400_000,
  };
}

const nearDays: Readonly<Record<number, string>> = { [-1]: "yesterday", 0: "today", 1: "tomorrow" };

const notKnown = "a time that is not known";

// "tomorrow", by the calendar of this zone. A day that is a week away or more has its date.
function dayWords(at: string, now: number, zone: string): string {
  const moment = momentOf(at);
  if (moment === null) return notKnown;
  const { dayNumber, weekday, date } = wallOf(moment, zone);
  const away = dayNumber - wallOf(now, zone).dayNumber;
  return nearDays[away] ?? (Math.abs(away) < 7 ? `${weekday}` : `${weekday}, ${date}`);
}

/** "tomorrow, 09:00", or that it is not known where it cannot be read. */
export function momentWords(at: string, now: number, zone: string): string {
  const moment = momentOf(at);
  return moment === null ? notKnown : `${dayWords(at, now, zone)}, ${wallOf(moment, zone).clock}`;
}

const season = 91 * 86_400_000;

/**
 * Whether clocks in both zones show the same now and in every season. Their names do not tell it: some
 * zones have two.
 */
export const isSameClock = (one: string, other: string, now: number): boolean =>
  one === other ||
  [0, 1, 2, 3].every((count) => {
    const [first, second] = [one, other].map((zone) => wallOf(now + count * season, zone));
    return first?.clock === second?.clock && first?.dayNumber === second?.dayNumber;
  });

/** The zone in which the reader sits. */
const ownZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;

/** " (Asia/Kolkata)" where the reader's own clock shows another time, and else nothing. */
export const zoneWords = (zone: string, now: number, own = ownZone()): string =>
  isSameClock(zone, own, now) ? "" : ` (${zone})`;

/** This time, or `null` once it is over: what became of it is not known here yet. */
export const stillAhead = (at: string | null, now: number): string | null =>
  at === null || Date.parse(at) < now ? null : at;

/**
 * Whether it starts nothing although nobody paused it: a time that the server saved cannot be read, so
 * the server gives no next one.
 */
export const isStuck = ({ paused, nextAt }: Pick<ScheduleView, "paused" | "nextAt">): boolean =>
  paused === null && nextAt === null;

/** What the person reads of such a one, beside the button "Change". */
export const stuckWords =
  "Nobody knows its next time, so nothing starts. Press “Change” and switch it on again.";

/** "Next: tomorrow, 09:00." */
export const nextWords = (at: string, now: number, zone: string, own = ownZone()): string =>
  `Next: ${momentWords(at, now, zone)}${zoneWords(zone, now, own)}.`;

/** "Next: Monday", beside words that say the time of day already. "Every 4 hours" does not say it. */
export const shortNext = (times: ScheduleTimes, at: string, now: number, zone: string): string =>
  `Next: ${times.kind === "days" ? dayWords(at, now, zone) : momentWords(at, now, zone)}`;

/** Why the next start is not at the time that was set, on a day on which the clock is put forward. */
export function jumpNote(times: ScheduleTimes, nextAt: string, zone: string): string | null {
  const next = momentOf(nextAt);
  if (times.kind === "hours" || next === null || wallOf(next, zone).clock === times.at) return null;
  return `On that day the clock jumps over ${times.at}.`;
}

/** Goes behind when it starts: what has to be on at that time. */
export const awakeWords = (runsIn: RunsIn): string =>
  runsIn === "elsewhere"
    ? "while Combraton is running and its computer is awake"
    : "while this computer is awake and Combraton is running";

/** The whole schedule in one sentence. `next` is `null` until the server has said the next time. */
export function sentenceOf(
  times: ScheduleTimes,
  runsIn: RunsIn,
  next: { readonly nextAt: string; readonly zone: string } | null,
  now: number,
): string {
  const all = `${timesWords(times)}, ${awakeWords(runsIn)}.`;
  return next === null ? all : `${all} ${nextWords(next.nextAt, now, next.zone)}`;
}

/** The limit of the open run, where the schedule has another one by now. A run keeps the one it began with. */
export const oldLimitWords = (minutes: number): string =>
  `The run that is open now keeps its own limit: it is ended after ${counted(minutes, "minute")} of work.`;

const open: Readonly<Record<RunsIn, string>> = {
  macApp: "You can close the window, but do not quit the app.",
  app: "Keep the app open: it ends with its last window.",
  thisComputer: "You can close this page, but Combraton has to keep running.",
  elsewhere: "You can close this page, but Combraton has to keep running on its computer.",
};

/** What the person may close and what not. */
export const openWords = (runsIn: RunsIn): string => open[runsIn];
