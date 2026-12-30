// A piece of work that starts by the clock: when it does, what the person agreed to, and what came of it.
import * as Schema from "effect/Schema";

import { operate, read } from "./call.ts";
import { RunState } from "./run-view.ts";

/** A time of day in the time zone of the server's computer, as "09:00". */
export const TimeOfDay = Schema.String.check(Schema.isPattern(/^([01]\d|2[0-3]):[0-5]\d$/));

const MOST_HOURS = 168;

/**
 * When a schedule is due. A weekday is a number, with 0 for Sunday. "hours" counts from its first
 * time on, also over the night and over the change to summer time.
 */
export const ScheduleTimes = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("days"),
    at: TimeOfDay,
    weekdays: Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 6 }))).check(
      Schema.isMinLength(1),
    ),
  }),
  Schema.Struct({
    kind: Schema.Literal("hours"),
    every: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MOST_HOURS })),
    firstAt: TimeOfDay,
  }),
]);
export type ScheduleTimes = typeof ScheduleTimes.Type;

/** How many minutes a run may work: at least one, at most a day. Waiting for the person is no work. */
export const LongestTime = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1440 }));

/**
 * What the person says yes to: one drawing by its number, the folder of the project, every command that
 * will run on their computer, and the ignored files that are copied. When any of it changes, the
 * schedule pauses.
 */
export const AgreedTo = Schema.Struct({
  version: Schema.Int,
  /** The whole path. It is for the person's own page only, and for no log or message to others. */
  folder: Schema.String,
  commands: Schema.Array(
    Schema.Struct({
      /** The step that runs it. `null` for the command that gets a new folder ready. */
      stepId: Schema.NullOr(Schema.String),
      command: Schema.String,
    }),
  ),
  copyFiles: Schema.Array(Schema.String),
  /** What each run is told to reach. Of a drawing of a chat it is what the chat said at the yes. */
  goal: Schema.optionalKey(Schema.String),
});
export type AgreedTo = typeof AgreedTo.Type;

/** Why a schedule starts nothing now. "you": the person paused it. */
export const WhyPaused = Schema.Literals([
  "you",
  "drawingChanged",
  "folderSetupChanged",
  "archived",
  "cannotStart",
]);
export type WhyPaused = typeof WhyPaused.Type;

/**
 * What became of a due time. "started" says nothing about the end: `run` does. "stoppedAtLimit" is a
 * run that the app ended because it had worked for as long as the person allowed.
 */
export const DueTimeState = Schema.Literals([
  "started",
  "stoppedAtLimit",
  "missed",
  "skipped",
  "refused",
]);
export type DueTimeState = typeof DueTimeState.Type;

/** One due time that is over, or all those that were missed in one go. */
export const DueTime = Schema.Struct({
  /** The last of them, when there are more. */
  dueAt: Schema.String,
  state: DueTimeState,
  /** What happened and why, in one sentence. */
  text: Schema.String,
  /** How many due times this line stands for. Only "missed" can have more than one. */
  count: Schema.Int,
  /** The first one. It is the same as `dueAt` when there is only one. */
  since: Schema.String,
  /** The run that it started, or the one that was still open then. */
  run: Schema.NullOr(
    Schema.Struct({
      runId: Schema.String,
      /** The number in the list of runs. That of the first path, when this is a second one. */
      number: Schema.Int,
      state: RunState,
    }),
  ),
});
export type DueTime = typeof DueTime.Type;

/** The schedule of a piece of work, as every page shows it. */
export const ScheduleView = Schema.Struct({
  times: ScheduleTimes,
  /** The time zone in which the server counts, such as "Asia/Kolkata". */
  zone: Schema.String,
  /** After so many minutes of work the app ends a run. It holds from the next run on. */
  minutes: Schema.Int,
  /** The same for the run that is open now. It keeps what it began with. Missing when it has no limit. */
  openRunMinutes: Schema.optionalKey(Schema.Int),
  /** `null` while it is paused. */
  nextAt: Schema.NullOr(Schema.String),
  paused: Schema.NullOr(Schema.Struct({ why: WhyPaused, text: Schema.String, at: Schema.String })),
  /** When the person read the commands and switched it on. */
  agreedAt: Schema.String,
  /** The newest first, and at most five. */
  lastTimes: Schema.Array(DueTime),
  /** How many due times were left out because of the run that is open now. */
  skipped: Schema.Int,
});
export type ScheduleView = typeof ScheduleView.Type;

/**
 * What is different since the last yes: what was agreed to then, and in sentences of the server all that
 * is not the same now. No `changes` when nothing is.
 */
export const SinceLastYes = Schema.Struct({
  agreed: AgreedTo,
  changes: Schema.Array(Schema.String),
});
export type SinceLastYes = typeof SinceLastYes.Type;

const work = { workId: Schema.String };
const nothing = Schema.Struct({});

/** The calls about schedules. Only a person makes, changes, pauses or removes one: no agent can. */
export const scheduleCalls = {
  /** What a schedule would run, and when for the first time. Refused when the work cannot run alone. */
  toSchedule: read(
    { ...work, times: ScheduleTimes },
    Schema.Struct({
      agree: AgreedTo,
      zone: Schema.String,
      nextAt: Schema.String,
      /** `null` before the first yes. Missing from a server that is older than this. */
      since: Schema.optionalKey(Schema.NullOr(SinceLastYes)),
    }),
  ),
  /**
   * Makes the schedule of a work, changes it, or switches it on again. `agree` is what `toSchedule`
   * gave and the person read. If it is anything else by now, nothing is saved.
   */
  saveSchedule: operate(
    { ...work, times: ScheduleTimes, minutes: LongestTime, agree: AgreedTo },
    nothing,
  ),
  /** Starts nothing any more until it is saved again. A run that is open goes on. */
  pauseSchedule: operate(work, nothing),
  /** The runs and their results stay. */
  removeSchedule: operate(work, nothing),
};
