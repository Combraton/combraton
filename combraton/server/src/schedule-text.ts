// What the agent in the chat about a workflow reads of its schedule. It can change nothing there.
import { listed } from "@combraton/drawing";
import type { DueTime, ScheduleTimes, ScheduleView } from "@combraton/drawing/views";

import { theirName } from "./others-words.ts";
import { inMinutes } from "./words.ts";

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const daysText = (days: readonly number[]) => {
  const all = [1, 2, 3, 4, 5, 6, 0].filter((day) => days.includes(day));
  return all.length === 7
    ? "every day"
    : `every ${listed(all.map((day) => weekdays[day] ?? "day"))}`;
};

const timesText = (times: ScheduleTimes) => {
  if (times.kind === "days") return `${daysText(times.weekdays)} at ${times.at}`;
  const every = times.every === 1 ? "every hour" : `every ${times.every} hours`;
  return `${every}, counted from ${times.firstAt} of its first day`;
};

/** "Tue, 29 Dec 2026, 09:00", as the clock on the wall of that zone shows it, where it can be read. */
const momentIn = (zone: string) => {
  const words = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (at: string) => {
    const moment = Date.parse(at);
    return Number.isNaN(moment) ? "a time that is not known" : words.format(moment);
  };
};

const became: Readonly<Record<DueTime["state"], string>> = {
  started: "a run started",
  stoppedAtLimit: "a run started, and was ended at its limit",
  missed: "missed",
  skipped: "left out",
  refused: "nothing could start",
};

const lineOf = ({ dueAt, state, text, count, run }: DueTime, moment: (at: string) => string) => {
  const times = count === 1 ? "" : `, ${count} times, the last one then`;
  const which = run === null ? "" : `, run ${run.number}`;
  return `- ${moment(dueAt)}: ${became[state]}${times}${which}. ${theirName(text)}`;
};

/** When a workflow starts by the clock, whether that is paused and why, and the last times. */
export function scheduleText(schedule: ScheduleView | null): string {
  if (schedule === null)
    return "# Its schedule\nIt has none: it starts only when the person does it.";
  const { times, zone, minutes, openRunMinutes, nextAt, paused, lastTimes, skipped } = schedule;
  const moment = momentIn(zone);
  const next =
    nextAt === null
      ? "Nobody knows its next time, so it starts nothing until the person switches it on again."
      : `Next time: ${moment(nextAt)}.`;
  const state =
    paused === null
      ? next
      : `It is paused since ${moment(paused.at)} and starts nothing: ${theirName(paused.text)}`;
  return [
    "# Its schedule",
    `It is set to start ${timesText(times)}. All these times are in the zone of the person's computer, ${zone}. A run may work for ${inMinutes(minutes)}.`,
    state,
    ...(openRunMinutes === undefined
      ? []
      : [`The run that is open now may work for ${inMinutes(openRunMinutes)}.`]),
    ...(skipped === 0 ? [] : [`Left out because of the run that is open now: ${skipped}.`]),
    ...(lastTimes.length === 0
      ? ["No time was due yet."]
      : ["The last times, the newest first:", ...lastTimes.map((one) => lineOf(one, moment))]),
    "Only the person makes, changes, pauses or switches it on, at the workflow. You cannot, also not with a proposal.",
  ].join("\n");
}
