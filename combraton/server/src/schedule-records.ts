// What is saved of the schedule of a work, and of its due times that are over.
import { Workflow } from "@combraton/drawing";
import { AgreedTo, ScheduleTimes, WhyPaused } from "@combraton/drawing/views";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { RunPlan } from "./records.ts";

const textOrNull = Schema.NullOr(Schema.String);
const json = Schema.fromJsonString;

/** The schedule of one piece of work. A work has at most one. */
export const ScheduleRecord = Schema.Struct({
  workId: Schema.String,
  times: json(ScheduleTimes),
  /** After so many minutes of work a run is ended. */
  minutes: Schema.Int,
  /** What the person read and said yes to. */
  agreed: json(AgreedTo),
  /** The drawing of `agreed.version` with its blanks filled, to say later what is different. */
  workflow: json(Workflow),
  /** What a run takes from the chat that the work began in, as it was at the yes. */
  fromChat: Schema.NullOr(
    json(RunPlan.mapFields(Struct.pick(["workflow", "reused", "continueChats"]))),
  ),
  agreedAt: Schema.String,
  /** From which moment "hours" are counted. `null` for "days". */
  first: textOrNull,
  paused: Schema.NullOr(
    json(
      Schema.Struct({
        why: WhyPaused,
        text: Schema.String,
        at: Schema.String,
        /** `text` as it was at the pause, once more was said behind it. */
        first: Schema.optionalKey(Schema.String),
      }),
    ),
  ),
  /** Every due time until this moment was looked at. */
  handledUntil: Schema.String,
  /** The time zone of the computer at that look. In another one, other moments are due. */
  zone: Schema.String,
}).pipe(
  Schema.encodeKeys({
    workId: "work_id",
    times: "times_json",
    agreed: "agreed_json",
    workflow: "workflow_json",
    fromChat: "from_chat_json",
    agreedAt: "agreed_at",
    first: "first_at",
    paused: "paused_json",
    handledUntil: "handled_until",
  }),
);
export type ScheduleRecord = typeof ScheduleRecord.Type;

/** What became of a due time, or of all that were missed in one go. There is one for each time. */
export const TimeRecord = Schema.Struct({
  workId: Schema.String,
  /** The last one, when there are more. */
  dueAt: Schema.String,
  state: Schema.Literals(["started", "missed", "skipped", "refused"]),
  text: Schema.String,
  count: Schema.Int,
  since: Schema.String,
  /** The run that it started, or because of which it was skipped. */
  runId: textOrNull,
}).pipe(
  Schema.encodeKeys({ workId: "work_id", dueAt: "due_at", since: "since_at", runId: "run_id" }),
);
export type TimeRecord = typeof TimeRecord.Type;

/** An open run that a schedule started, and how long it has worked of the time that it may. */
export const LimitedRun = Schema.Struct({
  runId: Schema.String,
  minutes: Schema.Int,
  workedMs: Schema.Int,
}).pipe(Schema.encodeKeys({ runId: "run_id", workedMs: "worked_ms" }));
export type LimitedRun = typeof LimitedRun.Type;
