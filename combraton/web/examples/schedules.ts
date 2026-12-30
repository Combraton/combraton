// oxlint-disable effecttsgo/global-date -- Plain examples with no Effect runtime.
// Workflows that start by the clock, or can. The fake server counts the next time from now on, by the
// clock of this computer, so that a picture says "tomorrow" on every day.
import type { AgreedTo, CallInput, ScheduleTimes, ScheduleView } from "@combraton/drawing/views";

import { fails, type Lane } from "./lane.ts";
import { pickupGoal, pickupWorkflow } from "./pickup.ts";
import { done, work } from "./story.ts";

const atTime = (day: Date, time: string) => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes);
};

/** The next start of these times after a moment, as the server would count it. */
export function nextStart(times: ScheduleTimes, now = new Date()): string {
  const time = times.kind === "days" ? times.at : times.firstAt;
  const days: readonly number[] = times.kind === "days" ? times.weekdays : [0, 1, 2, 3, 4, 5, 6];
  const next = Array.from({ length: 8 }, (_, ahead) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
    return atTime(day, time);
  }).find((start) => start > now && days.includes(start.getDay()));
  return (next ?? now).toISOString();
}

const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;

/** What a schedule of the example work would run. */
export const agreed: AgreedTo = {
  version: 1,
  folder: "~/code/fernpost",
  commands: [
    { stepId: null, command: "npm ci" },
    ...pickupWorkflow.steps.flatMap((step) =>
      step.kind === "check" ? [{ stepId: step.id, command: step.command }] : [],
    ),
  ],
  copyFiles: [".env"],
  goal: pickupGoal,
};

const toSchedule = ({ times }: CallInput<"toSchedule">) =>
  Promise.resolve({ agree: agreed, zone, nextAt: nextStart(times) });

const weekdays: ScheduleTimes = { kind: "days", at: "09:00", weekdays: [1, 2, 3, 4, 5] };

/** Every weekday, and it has started nothing yet. */
export const scheduleOn: ScheduleView = {
  times: weekdays,
  zone,
  minutes: 60,
  nextAt: nextStart(weekdays),
  paused: null,
  agreedAt: "2026-12-24T10:32:00.000Z",
  lastTimes: [],
  skipped: 0,
};

const paused: ScheduleView = {
  ...scheduleOn,
  nextAt: null,
  paused: {
    why: "drawingChanged",
    text: "The drawing is not the one that you agreed to.",
    at: "2026-12-24T11:00:00.000Z",
  },
};

const canSave = { toSchedule, saveSchedule: () => Promise.resolve({}) };

/** The lane of schedules. */
export const schedules: Lane = {
  works: [
    work("schedule", { runs: [done] }),
    work("schedule-draft"),
    work("schedule-on", { runs: [done], schedule: scheduleOn }),
    work("schedule-paused", { runs: [done], schedule: paused }),
    work("schedule-setup"),
    work("schedule-refused"),
  ],
  pages: {},
  answers: {
    schedule: canSave,
    "schedule-draft": canSave,
    "schedule-on": canSave,
    "schedule-paused": canSave,
    "schedule-setup": {
      toSchedule: fails(
        "Combraton does not know yet how to get a new folder of this project ready.",
        "Say which command prepares it and which files may be copied.",
        "setupNeeded",
      ),
    },
    "schedule-refused": {
      toSchedule,
      saveSchedule: fails(
        "The drawing, its goal or a command has changed since you read it, so nothing was switched on.",
        "Read it again, then switch the schedule on.",
        "notNow",
      ),
    },
  },
};
