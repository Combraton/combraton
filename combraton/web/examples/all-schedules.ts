// The schedules of all projects, as the page of all of them gets them.
import type { ScheduleView, WhyPaused } from "@combraton/drawing/views";

import type { OneSchedule } from "../src/index.ts";
import { callsOf } from "./fake-server.ts";
import { nextStart, scheduleOn } from "./schedules.ts";
import { works } from "./works.ts";

const one = (
  workId: string,
  title: string,
  project: string,
  change: Partial<ScheduleView> = {},
): OneSchedule => ({
  key: workId,
  workId,
  title,
  project,
  computer: null,
  connected: true,
  schedule: { ...scheduleOn, ...works.get(workId)?.schedule, ...change },
  calls: callsOf(workId),
});

const pausedBy = (why: WhyPaused, text: string): Partial<ScheduleView> => ({
  nextAt: null,
  paused: { why, text, at: "2026-12-24T11:00:00.000Z" },
});

const everyFourHours = { kind: "hours", every: 4, firstAt: "10:00" } as const;
const mondays = { kind: "days", at: "07:30", weekdays: [1] } as const;

const all: readonly OneSchedule[] = [
  one("schedule-waits", "Find out why orders arrive twice", "harbour-shop"),
  one("schedule-paused", "Tidy the reports", "birds", { times: mondays }),
  one("schedule-on", "Look for broken links", "harbour-docs", {
    times: everyFourHours,
    nextAt: nextStart(everyFourHours),
  }),
  one("schedule-you", "Bring the packages up to date", "harbour-shop", {
    times: mondays,
    ...pausedBy("you", "You paused it."),
  }),
];

const examples: Readonly<Record<string, readonly OneSchedule[]>> = {
  schedules: all,
  "schedules-computers": all.map((each, at) => ({
    ...each,
    computer: at === 2 ? "the studio Mac" : "this laptop",
    connected: at !== 2,
  })),
};

/** The schedules on the page with this name. Empty for "schedules-none". */
export const exampleSchedules = (example: string): readonly OneSchedule[] =>
  examples[example] ?? [];
