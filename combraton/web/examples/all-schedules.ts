// The schedules of all projects, as the page of all of them gets them.
import type { ScheduleView, WhyPaused } from "@combraton/drawing/views";

import { needsOf, type OneSchedule } from "../src/schedule/schedule-rows.ts";
import { callsOf } from "./fake-server.ts";
import { nextStart, scheduleOn } from "./schedules.ts";
import { rowOf, works } from "./works.ts";

const one = (
  workId: string,
  title: string,
  project: string,
  change: Partial<ScheduleView> = {},
): OneSchedule => {
  const work = works.get(workId);
  return {
    key: workId,
    workId,
    title,
    project,
    computer: null,
    connected: true,
    state: work?.state ?? "draft",
    needs: work ? needsOf(rowOf(work)) : null,
    schedule: { ...scheduleOn, ...work?.schedule, ...change },
    calls: callsOf(workId),
  };
};

const pausedBy = (why: WhyPaused, text: string): Partial<ScheduleView> => ({
  nextAt: null,
  paused: { why, text, at: "2026-12-24T11:00:00.000Z" },
});

const evenings = { kind: "days", at: "18:00", weekdays: [0, 1, 2, 3, 4, 5, 6] } as const;
const mondays = { kind: "days", at: "07:30", weekdays: [1] } as const;

const all: readonly OneSchedule[] = [
  one("schedule-waits", "Find out why orders arrive twice", "harbour-shop"),
  one("schedule-paused", "Tidy the reports", "birds", { times: mondays }),
  one("schedule-on", "Look for broken links", "harbour-docs", {
    times: evenings,
    nextAt: nextStart(evenings),
  }),
  one("schedule-you", "Bring the packages up to date", "harbour-shop", {
    times: mondays,
    ...pausedBy(
      "you",
      "You paused it. The workflow has changed since your yes: The command of “Tests” is “npm test” now.",
    ),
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
