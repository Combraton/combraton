import * as Schema from "effect/Schema";

import { AgentId } from "../workflow.ts";
import { NoteAuthor, NoteKind } from "./memory-view.ts";

/** A note that came out of a step. The person keeps or drops it on the receipt. */
export const NoteView = Schema.Struct({
  memoryId: Schema.String,
  kind: NoteKind,
  text: Schema.String,
  by: NoteAuthor,
  confirmed: Schema.Boolean,
  files: Schema.Array(Schema.String),
  /** What the person wrote about it themselves. Missing when nothing of theirs is known. */
  quote: Schema.optionalKey(Schema.String),
});
export type NoteView = typeof NoteView.Type;

/** The short account at the end of a run: asked, done, proved, not proved, decisions and cost. */
export const Receipt = Schema.Struct({
  runId: Schema.String,
  asked: Schema.String,
  done: Schema.Array(Schema.Struct({ name: Schema.String, line: Schema.String })),
  proved: Schema.Array(
    Schema.Struct({ name: Schema.String, command: Schema.String, line: Schema.String }),
  ),
  notProved: Schema.Array(Schema.String),
  /**
   * The commands that the app allowed by itself, because the person had allowed them for the run, and
   * how often in this step. `folder` is a `ShortFolder`. Missing when there are none.
   */
  allowedByItself: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        stepId: Schema.String,
        name: Schema.String,
        command: Schema.String,
        folder: Schema.String,
        times: Schema.Int,
      }),
    ),
  ),
  decisions: Schema.Array(NoteView),
  /** So many notes are not in `decisions` because the person dropped them. Missing when none are. */
  notesDropped: Schema.optionalKey(Schema.Int),
  files: Schema.Array(Schema.String),
  /** US dollars, without the agents in `costMissingFor`. `null` when no agent reports it. */
  cost: Schema.NullOr(Schema.Finite),
  costMissingFor: Schema.Array(AgentId),
  milliseconds: Schema.Finite,
  mergedAt: Schema.NullOr(Schema.String),
});
export type Receipt = typeof Receipt.Type;

/**
 * A file outside the folder of a run. That an agent made it is only what the agent says, so a page
 * writes `toldNotChecked` beside it. What the server saw is from the moment of the call.
 */
export const ToldFileView = Schema.Struct({
  /** As the agent wrote it. It can hold any sign, so a page shows it through `showSigns`. */
  path: Schema.String,
  /** What it is, in the few words of the agent. May be empty. */
  what: Schema.String,
  /** The step whose agent named it last, and the name of that step. */
  stepId: Schema.String,
  name: Schema.String,
  /**
   * "gone": there is no such file now. "notLooked": it is no whole path, it leads to another
   * computer, or nobody could tell in time. Only with "there" are the values below known.
   */
  state: Schema.Literals(["there", "gone", "notLooked"]),
  /** The path to open when the person clicks, with `~` written out. `null` unless it is there. */
  opens: Schema.NullOr(Schema.String),
  /** A "link" was not followed: size and time are its own, and it can lead anywhere. */
  kind: Schema.NullOr(Schema.Literals(["file", "folder", "link", "other"])),
  /** In bytes, and only for a "file". */
  size: Schema.NullOr(Schema.Finite),
  /** When it was changed last. */
  changedAt: Schema.NullOr(Schema.String),
  /** Whether that was after the run began in which its step worked. `false`: it is older than the work. */
  changedSinceStart: Schema.NullOr(Schema.Boolean),
});
export type ToldFileView = typeof ToldFileView.Type;

/** The last words of the agent whose work is the result of a run. */
export const RunAnswer = Schema.Struct({
  stepId: Schema.String,
  name: Schema.String,
  agent: AgentId,
  /** The line on the card of the step. */
  line: Schema.String,
  /** The whole last answer, as Markdown. `null` when it says no more than `line`: then show that. */
  said: Schema.NullOr(Schema.String),
  /** A second path took it over from the first one. */
  reused: Schema.Boolean,
});
export type RunAnswer = typeof RunAnswer.Type;

/**
 * What came out of a run, for the person who started it. It is only for the page: `said` and the
 * paths never go into a branch, a pull request or Telegram, so neither is in the receipt.
 */
export const RunResult = Schema.Struct({
  runId: Schema.String,
  /** `null` when no agent has ended with something to say. */
  answer: Schema.NullOr(RunAnswer),
  /** What agents told of files outside the folder of the run, each path once. */
  files: Schema.Array(ToldFileView),
  /** What is open: the same sentences as `notProved` of the receipt, what nobody checked first. */
  open: Schema.Array(Schema.String),
});
export type RunResult = typeof RunResult.Type;
