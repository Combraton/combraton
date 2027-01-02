// When a workflow starts by the clock, as the person types it, and what is wrong with that.
import type { ScheduleTimes } from "@combraton/drawing/views";

/** What stands in the fields. Those of another kind keep their words while they are not shown. */
export interface When {
  readonly kind: "weekdays" | "days" | "hours";
  readonly at: string;
  /** Sunday is 0. */
  readonly weekdays: readonly number[];
  readonly every: string;
  readonly firstAt: string;
}

const mondayToFriday = [1, 2, 3, 4, 5];

/** What stands there before the person changes anything. */
export const firstWhen: When = {
  kind: "weekdays",
  at: "09:00",
  weekdays: mondayToFriday,
  every: "4",
  firstAt: "09:00",
};

/** The time of a day, as "09:00", or `null` when that is none. Also "9:00", "9.00" and "0900" are. */
export function timeOf(typed: string): string | null {
  const found = /^(\d{1,2})[:.]?(\d{2})$/.exec(typed.trim());
  if (!found) return null;
  const [hours, minutes] = [Number(found[1]), Number(found[2])];
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function wholeNumber(typed: string, most: number): number | null {
  if (!/^[0-9]{1,6}$/.test(typed.trim())) return null;
  const number = Number(typed);
  return number >= 1 && number <= most ? number : null;
}

const mostHours = 168;
const mostMinutes = 1440;

/** The longest time in minutes, or `null` when that is none. */
export const minutesOf = (typed: string) => wholeNumber(typed, mostMinutes);

/** What to say at the field of the longest time while it is wrong. */
export const wrongMinutes = `Write a whole number from 1 to ${mostMinutes}. That is one day.`;

/** Whether these are the five days of the week on which most people work. */
export const isMondayToFriday = (weekdays: readonly number[]) =>
  weekdays.length === 5 && mondayToFriday.every((day) => weekdays.includes(day));

/** The times that the server gets, or `null` while a field is wrong. */
export function timesOf({ kind, ...when }: When): ScheduleTimes | null {
  if (kind === "hours") {
    const every = wholeNumber(when.every, mostHours);
    const firstAt = timeOf(when.firstAt);
    return every === null || firstAt === null ? null : { kind, every, firstAt };
  }
  const at = timeOf(when.at);
  const [first, ...more] =
    kind === "weekdays" ? mondayToFriday : when.weekdays.toSorted((one, other) => one - other);
  return at === null || first === undefined
    ? null
    : { kind: "days", at, weekdays: [first, ...more] };
}

type Wrong = Partial<Record<Exclude<keyof When, "kind">, string>>;

const noTime = "Write a time from 00:00 to 23:59, such as 09:00.";

/** What is wrong in the fields that are on the page, by field. */
export function wrongIn({ kind, at, weekdays, every, firstAt }: When): Wrong {
  if (kind === "hours") {
    return {
      ...(wholeNumber(every, mostHours) === null && {
        every: `Write a whole number from 1 to ${mostHours}.`,
      }),
      ...(timeOf(firstAt) === null && { firstAt: noTime }),
    };
  }
  return {
    ...(timeOf(at) === null && { at: noTime }),
    ...(kind === "days" && weekdays.length === 0 && { weekdays: "Choose at least one day." }),
  };
}

/** The fields for times that were agreed before. */
export function whenOf(times: ScheduleTimes): When {
  if (times.kind === "hours") {
    return { ...firstWhen, kind: "hours", every: String(times.every), firstAt: times.firstAt };
  }
  const { at, weekdays } = times;
  return { ...firstWhen, kind: isMondayToFriday(weekdays) ? "weekdays" : "days", at, weekdays };
}
