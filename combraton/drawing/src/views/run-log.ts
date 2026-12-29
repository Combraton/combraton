// What happened in a run that the chats of its agents do not tell, for the log of all steps.
import * as Schema from "effect/Schema";

import { ShortFolder } from "./run-view.ts";
import { ChatRound } from "./step-details.ts";

const inStep = { stepId: Schema.String, round: Schema.Int };
const stepOrNull = Schema.NullOr(Schema.String);

/** One thing that happened. The words of an agent are not here, because they stand in its chat. */
export const RunLogEvent = Schema.Union([
  /**
   * A later round of a step begins. Without a reason the step looks again at work that was sent back
   * to another one.
   */
  Schema.Struct({
    type: Schema.Literal("round"),
    ...inStep,
    reasons: ChatRound.fields.reasons,
  }),
  /** The command of a check ended. `exitCode` is `null` when it did not run to its end. */
  Schema.Struct({
    type: Schema.Literal("check"),
    ...inStep,
    command: Schema.String,
    exitCode: Schema.NullOr(Schema.Int),
    /** The sentence on its card, made of the whole output. Left out by a server that is older. */
    line: Schema.optionalKey(Schema.String),
    milliseconds: Schema.Finite,
    /** The end of what it printed. */
    output: Schema.String,
    /** So many lines before `output` are left out here. `stepDetails` has them. */
    missing: Schema.Int,
    /** It printed so much that its beginning was not even saved. */
    cutOff: Schema.Boolean,
  }),
  Schema.Struct({ type: Schema.Literal("asked"), stepId: Schema.String, text: Schema.String }),
  /** What the person answered to a question of the drawing, or said to a permission. */
  Schema.Struct({ type: Schema.Literal("answered"), stepId: Schema.String, text: Schema.String }),
  /** The app said yes in the place of the person, who had allowed this command for the run. */
  Schema.Struct({
    type: Schema.Literal("allowedByItself"),
    stepId: Schema.String,
    command: Schema.String,
    folder: ShortFolder,
  }),
  /** A note that an agent wrote down, and that the person has not dropped since. */
  Schema.Struct({ type: Schema.Literal("note"), stepId: Schema.String, text: Schema.String }),
  /** A step that only reads had changed these files, and they were put back. */
  Schema.Struct({
    type: Schema.Literal("undone"),
    stepId: Schema.String,
    files: Schema.Array(Schema.String),
  }),
  /** The run stands still. `byYou` when the person stopped it, so nothing went wrong. */
  Schema.Struct({
    type: Schema.Literal("paused"),
    stepId: stepOrNull,
    text: Schema.String,
    byYou: Schema.Boolean,
  }),
  /** The person let it go on, or with `redo` let the step begin anew. */
  Schema.Struct({
    type: Schema.Literal("continued"),
    stepId: stepOrNull,
    redo: Schema.Boolean,
    note: Schema.String,
  }),
  /**
   * The person gave the run up, or with `atLimit` the app ended it, because it had worked for the so
   * many minutes that its schedule allows.
   */
  Schema.Struct({ type: Schema.Literal("ended"), atLimit: Schema.optionalKey(Schema.Int) }),
]);
export type RunLogEvent = typeof RunLogEvent.Type;

/** A chat in which a step worked, and when it did so in this run. */
export const RunLogChat = Schema.Struct({
  stepId: Schema.String,
  chatId: Schema.String,
  from: Schema.String,
  /** `null` while the step works in it. */
  to: Schema.NullOr(Schema.String),
});
export type RunLogChat = typeof RunLogChat.Type;

/** All that the log of a run is made from, besides the lines of these chats. */
export const RunLog = Schema.Struct({
  chats: Schema.Array(RunLogChat),
  /** In their order. `number` names one in this run. */
  lines: Schema.Array(Schema.Struct({ number: Schema.Int, at: Schema.String, event: RunLogEvent })),
});
export type RunLog = typeof RunLog.Type;
