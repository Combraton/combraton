// oxlint-disable effecttsgo/global-date -- Plain examples with no Effect runtime.
// Workflows that start by the clock, or can. The fake server counts the next time from now on, by the
// clock of this computer, so that a picture says "tomorrow" on every day.
import { describeChange, describeChanges, type Workflow } from "@combraton/drawing";
import type {
  AgreedTo,
  CallInput,
  DueTime,
  RunState,
  RunView,
  ScheduleTimes,
  ScheduleView,
  SinceLastYes,
} from "@combraton/drawing/views";

import { fails, type Lane, nothing } from "./lane.ts";
import { pickupGoal, pickupWorkflow } from "./pickup.ts";
import { asksQuestion } from "./questions.ts";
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

/** The drawing of the last yes in the paused example: Claude Code built then. */
const drawnThen: Workflow = {
  ...pickupWorkflow,
  steps: pickupWorkflow.steps.map((step) =>
    step.kind === "agent" && step.id === "build" ? { ...step, agent: "claude" } : step,
  ),
};

const toScheduleSince =
  (since: SinceLastYes | null) =>
  ({ times }: CallInput<"toSchedule">) =>
    Promise.resolve({ agree: agreed, zone, nextAt: nextStart(times), since });
const toSchedule = toScheduleSince(null);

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

const nineOn = (daysAgo: number) => {
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
  return atTime(day, "09:00").toISOString();
};

const time = (daysAgo: number, change: Partial<DueTime>): DueTime => {
  const dueAt = nineOn(daysAgo);
  const text = "It started in time.";
  return { dueAt, since: dueAt, count: 1, state: "started", text, run: null, ...change };
};

const runOf = (name: string, number: number, state: RunState) => ({
  runId: `${name}-run-1`,
  number,
  state,
});

// "Needs you" knows a request by its id, and lists those of all examples.
const waits: RunView = {
  ...asksQuestion,
  requests: asksQuestion.requests.map((one) => ({ ...one, requestId: "request-schedule" })),
};

/** One line of each kind. Run 9 waits since two days, so the time of yesterday was skipped. */
const manyTimes: readonly DueTime[] = [
  time(1, {
    state: "skipped",
    text: "Run 9 still waited for your answer, so no other one started.",
    run: runOf("schedule-waits", 9, "needsYou"),
  }),
  time(2, { run: runOf("schedule-waits", 9, "needsYou") }),
  time(3, {
    state: "stoppedAtLimit",
    text: "It started in time. After 60 minutes of work it was ended.",
    run: runOf("older", 8, "ended"),
  }),
  time(4, {
    state: "refused",
    text: "Codex could not work: not installed, switched off or not signed in.",
  }),
  time(5, {
    state: "missed",
    count: 3,
    since: nineOn(7),
    text: "This computer slept, or its clock was put forward.",
  }),
];

const paused: ScheduleView = {
  ...scheduleOn,
  nextAt: null,
  paused: {
    why: "drawingChanged",
    text: describeChange(drawnThen, pickupWorkflow) ?? "",
    at: "2026-12-24T11:00:00.000Z",
  },
};

const canSave = {
  toSchedule,
  saveSchedule: nothing,
  pauseSchedule: nothing,
  removeSchedule: nothing,
};
const canChange = { ...canSave, toSchedule: toScheduleSince({ agreed, changes: [] }) };

/** The lane of schedules. */
export const schedules: Lane = {
  works: [
    work("schedule", { runs: [done] }),
    work("schedule-draft"),
    work("schedule-on", { runs: [done], schedule: scheduleOn }),
    work("schedule-paused", { runs: [done], schedule: paused }),
    work("schedule-waits", {
      runs: [waits],
      schedule: { ...scheduleOn, skipped: 1, lastTimes: manyTimes },
    }),
    work("schedule-setup"),
    work("schedule-refused"),
  ],
  pages: {
    schedules: "schedules",
    "schedules-none": "schedules",
    "schedules-computers": "schedules",
  },
  answers: {
    schedule: canSave,
    "schedule-draft": canSave,
    "schedule-on": canChange,
    "schedule-paused": {
      ...canSave,
      toSchedule: toScheduleSince({
        agreed: { ...agreed, version: 0 },
        changes: describeChanges(drawnThen, pickupWorkflow),
      }),
    },
    "schedule-waits": canChange,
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
