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
