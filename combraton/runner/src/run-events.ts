// What happens in a run. The events are saved, and the screen and the receipt are made from them.
import { AgentId, Workflow } from "@combraton/drawing";
import { OfferedAnswer, RequestAnswer, Trouble, WorksWith } from "@combraton/drawing/views";
import * as Schema from "effect/Schema";

import { AppClosed } from "./app-closed.ts";
import { FilePoint } from "./folders.ts";
import { ChatPoint, StepEnd, WholeCommand } from "./slot.ts";

/** The first names of a list of files, and how many there are. */
const SomeFiles = Schema.Struct({ paths: Schema.Array(Schema.String), count: Schema.Int });

/**
 * What a command did to the files. `before` and `after` are names of all files together, so that two
 * moments can be compared. `changed` has also those that it removed.
 */
export const CommandFiles = Schema.Struct({
  before: Schema.String,
  after: Schema.String,
  changed: SomeFiles,
  added: SomeFiles,
});
export type CommandFiles = typeof CommandFiles.Type;

/** Who made a new drawing of a run. It holds only after the person said yes to it. */
export const ProposedBy = Schema.Union([Schema.Literal("person"), AgentId]);
export type ProposedBy = typeof ProposedBy.Type;

const newPlan = {
  /** The whole drawing, with its blanks filled. */
  workflow: Workflow,
  /** What the person said with it, for every agent that starts after it. It can be empty. */
  words: Schema.String,
  proposedBy: ProposedBy,
};

const inStep = { stepId: Schema.String, round: Schema.Int };
const stepOrNull = Schema.NullOr(Schema.String);

/**
 * When the app was closed last while the agent of this step was at work. `null` at an agent that is
 * gone: the app was open all the time and saw it. At its other events it is missing then, and
 * everywhere in runs from before this field.
 */
const appClosed = Schema.optionalKey(Schema.NullOr(AppClosed));

/** One thing that happened in a run. A saved event is never changed, so add fields as optional. */
export const RunEvent = Schema.Union([
  /**
   * Saved before each start of an agent, so that nothing is done twice when the app stops at that
   * moment. `again` is the second agent after a crash. `chatId` is the chat to go on in.
   */
  Schema.Struct({
    type: Schema.Literal("stepStarting"),
    ...inStep,
    again: Schema.Boolean,
    filesBefore: FilePoint,
    chatId: Schema.NullOr(Schema.String),
    appClosed,
  }),
  /** `brief` is word for word what the agent was given. A check and a question have no agent. */
  Schema.Struct({
    type: Schema.Literal("stepStarted"),
    ...inStep,
    chatId: Schema.NullOr(Schema.String),
    brief: Schema.NullOr(Schema.String),
    /** To put the files back or start a second path here. `null` for a question. */
    filesBefore: Schema.NullOr(FilePoint),
    /** Missing when nobody could say it, and in runs from before this field. */
    worksWith: Schema.optionalKey(WorksWith),
  }),
  /**
   * `savePoint` is where the chat stood then, so that a second path can go on in a copy of it. It is
   * `null` when the chat could not be read.
   */
  Schema.Struct({
    type: Schema.Literal("stepEnded"),
    ...inStep,
    end: StepEnd,
    savePoint: Schema.NullOr(ChatPoint),
    appClosed,
  }),
  /** `exitCode` is `null` when the command could not start or was stopped. */
  Schema.Struct({
    type: Schema.Literal("checkEnded"),
    ...inStep,
    command: Schema.String,
    exitCode: Schema.NullOr(Schema.Int),
    output: Schema.String,
    /** Missing when nobody could look. Then nobody can tell later whether the files changed. */
    files: Schema.optionalKey(CommandFiles),
  }),
  Schema.Struct({
    type: Schema.Literal("asked"),
    requestId: Schema.String,
    stepId: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("answered"),
    requestId: Schema.String,
    stepId: Schema.String,
    answer: RequestAnswer,
  }),
  Schema.Struct({
    type: Schema.Literal("permissionAsked"),
    requestId: Schema.String,
    stepId: Schema.String,
    chatId: Schema.String,
    title: Schema.String,
    detail: Schema.String,
    /** Missing when the runner did not know all of it. Then it can be allowed only once. */
    wholeCommand: Schema.optionalKey(WholeCommand),
    /** What it wants beyond `detail`. Missing when that is all. */
    mayAlso: Schema.optionalKey(Schema.Array(Schema.String)),
    appClosed,
  }),
  Schema.Struct({
    type: Schema.Literal("permissionAnswered"),
    requestId: Schema.String,
    /** `null` when nobody answered here and it is no longer asked. So a yes before it did not count. */
    allowed: Schema.NullOr(Schema.Boolean),
    /** The person allowed the same command for the rest of this run too. */
    forRun: Schema.optionalKey(Schema.Boolean),
  }),
  /**
   * The app said yes without asking, because the person had allowed this command for the run in the
   * request `because`. When the agent did not get that yes, "permissionAsked" follows.
   */
  Schema.Struct({
    type: Schema.Literal("allowedByItself"),
    requestId: Schema.String,
    stepId: Schema.String,
    wholeCommand: WholeCommand,
    because: Schema.String,
  }),
  /** What the person allowed for this run in that request is asked again from now on. */
  Schema.Struct({ type: Schema.Literal("permissionTakenBack"), requestId: Schema.String }),
  /** An agent asks something in words. Without `answers`, the person answers it in the agent's chat. */
  Schema.Struct({
    type: Schema.Literal("agentAsked"),
    requestId: Schema.String,
    stepId: Schema.String,
    chatId: Schema.String,
    title: Schema.String,
    answers: Schema.optionalKey(Schema.Array(OfferedAnswer)),
    /** Whether the agent takes other words too. */
    canSay: Schema.optionalKey(Schema.Boolean),
    appClosed,
  }),
  /** The question was answered, or is no longer asked. */
  Schema.Struct({
    type: Schema.Literal("agentAnswered"),
    requestId: Schema.String,
    /**
     * What the person said, when it is known. It is for the screen: the agents after this step are
     * told by `personSaid` at its end.
     */
    answer: Schema.optionalKey(Schema.String),
  }),
  /** The work went back to the step `to`, by a loop or by the person. `round` is its new round. */
  Schema.Struct({
    type: Schema.Literal("sentBack"),
    from: Schema.String,
    to: Schema.String,
    round: Schema.Int,
    note: Schema.String,
    /** What the person said of it. The note begins with these words, and the rest is by others. */
    personSays: Schema.optionalKey(Schema.String),
  }),
  /** `brief` is what the second agent was given. Runs from before this field do not have it. */
  Schema.Struct({
    type: Schema.Literal("agentRestarted"),
    ...inStep,
    chatId: Schema.String,
    brief: Schema.optionalKey(Schema.String),
    worksWith: Schema.optionalKey(WorksWith),
    appClosed,
  }),
  /** A step that only reads had changed these files, and they were put back. */
  Schema.Struct({
    type: Schema.Literal("changesUndone"),
    stepId: Schema.String,
    files: Schema.Array(Schema.String),
  }),
  Schema.Struct({
    type: Schema.Literal("paused"),
    stepId: stepOrNull,
    why: Trouble,
    text: Schema.String,
    /** The step would be told more than the app can send. No reason of its own: an older app reads it too. */
    isTooLong: Schema.optionalKey(Schema.Literal(true)),
    appClosed,
  }),
  /** `note` is what the person wants different, for the brief of the step that runs again. */
  Schema.Struct({
    type: Schema.Literal("continued"),
    stepId: stepOrNull,
    redo: Schema.Boolean,
    note: Schema.String,
  }),
  /** The person changed what had not begun yet. From here on this drawing holds. */
  Schema.Struct({ type: Schema.Literal("planChanged"), ...newPlan }),
  /** The drawing reached its end. Only "wentOn" may follow. */
  Schema.Struct({ type: Schema.Literal("finished") }),
  /** The person went on after the end, in the same folder. From here on this drawing holds. */
  Schema.Struct({ type: Schema.Literal("wentOn"), ...newPlan }),
  /** The person gave the run up. Nothing follows. */
  Schema.Struct({ type: Schema.Literal("ended") }),
]);
export type RunEvent = typeof RunEvent.Type;

/** A saved event: its place in the run, counted from 1 without a gap, and when it happened. */
export const NumberedRunEvent = Schema.Struct({
  number: Schema.Int,
  at: Schema.String,
  event: RunEvent,
});
export type NumberedRunEvent = typeof NumberedRunEvent.Type;
