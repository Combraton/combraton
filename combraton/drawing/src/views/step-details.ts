import * as Schema from "effect/Schema";

import { GivenPart } from "./given.ts";
import { GivenMemory } from "./memory-view.ts";
import { NoteView } from "./receipt.ts";

/** One changed file. `patch` is its difference as text, or `null` when it is not text. */
export const FileChange = Schema.Struct({
  path: Schema.String,
  how: Schema.Literals(["added", "changed", "removed"]),
  patch: Schema.NullOr(Schema.String),
  /** Without a patch, a name for what is in it before and now. With another one, it changed again. */
  content: Schema.optionalKey(Schema.String),
});
export type FileChange = typeof FileChange.Type;

/** A round of a step that began because its work was sent back. */
export const ChatRound = Schema.Struct({
  /** The message with which it begins in the chat of the step. */
  messageId: Schema.String,
  round: Schema.Int,
  /** Who sent it back. Two reviews side by side can both do that. */
  reasons: Schema.Array(
    Schema.Struct({
      by: Schema.Literals(["review", "check", "you"]),
      /** The name of the step that sent it back. */
      name: Schema.String,
      /** What the review wants changed, or the command that failed. */
      why: Schema.String,
    }),
  ),
});
export type ChatRound = typeof ChatRound.Type;

/**
 * The end of what a command printed, at most 200 lines or 64 KB: as a terminal shows it, and without
 * keys and passwords. A "…" stands for a word that may be half of a key.
 */
export const LastLines = Schema.Struct({
  text: Schema.String,
  /** Whether there was more before it. */
  isCut: Schema.Boolean,
});
export type LastLines = typeof LastLines.Type;

/** What the command of a check does now. It is never saved, so after a restart it begins anew. */
export const CheckNow = Schema.Struct({
  /** `null` when no command works in this step. How the last one ended is in `StepDetails`. */
  atWork: Schema.NullOr(
    Schema.Struct({
      round: Schema.Int,
      startedAt: Schema.String,
      /** When it printed something last. `null` when it has printed nothing yet. */
      printedAt: Schema.NullOr(Schema.String),
      ...LastLines.fields,
    }),
  ),
});
export type CheckNow = typeof CheckNow.Type;

/** What a click on a step shows beside its chat: what it was given, and what came out. */
export const StepDetails = Schema.Struct({
  runId: Schema.String,
  stepId: Schema.String,
  round: Schema.Int,
  brief: Schema.NullOr(Schema.String),
  /** What of the message is about this work, part by part. An older app does not send it. */
  parts: Schema.optionalKey(Schema.Array(GivenPart)),
  memoryGiven: Schema.Array(GivenMemory),
  /** The notes that the person left out for this step before this path, with what they said. */
  memoryLeftOut: Schema.optionalKey(
    Schema.Array(Schema.Struct({ memoryId: Schema.String, text: Schema.String })),
  ),
  /** The memory part of the brief, word for word. */
  memoryText: Schema.String,
  /** What memory did not look through, so that nobody thinks it did. */
  notSearched: Schema.Array(Schema.String),
  command: Schema.NullOr(
    Schema.Struct({
      command: Schema.String,
      exitCode: Schema.NullOr(Schema.Int),
      /** As it was saved, also with a key that the command printed. */
      output: Schema.String,
      /** What to show of it. An older app does not send it. */
      lastLines: Schema.optionalKey(LastLines),
      /** Both or none. None when the app was stopped in the middle, so nobody saw the end. */
      startedAt: Schema.optionalKey(Schema.String),
      endedAt: Schema.optionalKey(Schema.String),
    }),
  ),
  changedFiles: Schema.Array(FileChange),
  notes: Schema.Array(NoteView),
  attempts: Schema.Int,
});
export type StepDetails = typeof StepDetails.Type;
