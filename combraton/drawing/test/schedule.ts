// What the calls about schedules send and get, for the test of the wire.
import type { CallAnswer, CallInput, ScheduleView } from "../src/views/index.ts";

type Names = "toSchedule" | "saveSchedule" | "pauseSchedule" | "removeSchedule";

const work = { workId: "work-1" };
const times = { kind: "days", at: "09:00", weekdays: [1, 2, 3, 4, 5] } as const;
const agree = {
  version: 3,
  folder: "/code/my project",
  commands: [
    { stepId: null, command: "npm ci" },
    { stepId: "tests", command: "npm test" },
  ],
  copyFiles: [".env"],
  goal: "Look for broken links",
};

/** One example for each of these calls. */
export const aboutSchedules: {
  readonly [Name in Names]: { readonly input: CallInput<Name>; readonly answer: CallAnswer<Name> };
} = {
  toSchedule: {
    input: { ...work, times: { kind: "hours", every: 4, firstAt: "18:00" } },
    answer: { agree, zone: "Asia/Kolkata", nextAt: "2026-12-30T03:30:00.000Z" },
  },
  saveSchedule: { input: { ...work, times, minutes: 60, agree }, answer: {} },
  pauseSchedule: { input: work, answer: {} },
  removeSchedule: { input: work, answer: {} },
};

/** A schedule whose run waits, and that could not start twice because of that. */
export const schedule: ScheduleView = {
  times,
  zone: "Asia/Kolkata",
  minutes: 60,
  nextAt: "2026-12-30T03:30:00.000Z",
  paused: null,
  agreedAt: "2026-12-24T10:00:00.000Z",
  lastTimes: [
    {
      dueAt: "2026-12-29T03:30:00.000Z",
      since: "2026-12-29T03:30:00.000Z",
      count: 1,
      state: "skipped",
      text: "Run 1 still waited for your answer.",
      run: { runId: "run-1", number: 1, state: "needsYou" },
    },
  ],
  skipped: 1,
};
