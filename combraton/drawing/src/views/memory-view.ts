import * as Schema from "effect/Schema";

import { AgentId } from "../workflow.ts";

/** What a note in memory is: a decision, something found out, or an idea that was turned down. */
export const NoteKind = Schema.Literals(["decision", "finding", "rejected"]);
export type NoteKind = typeof NoteKind.Type;

const NoteAgent = Schema.Literals([...AgentId.literals, "unknown"]);

/** Who wrote a note: the person using the app, or an agent. "unknown" is one that no drawing can use. */
export const NoteAuthor = Schema.Literals(["person", ...NoteAgent.literals]);
export type NoteAuthor = typeof NoteAuthor.Type;

/** One time a memory was used: put into a brief, looked up by an agent, or acted on. */
export const MemoryUse = Schema.Struct({
  how: Schema.Literals(["given", "lookedUp", "actedOn"]),
  by: NoteAgent,
  workId: Schema.NullOr(Schema.String),
  stepId: Schema.NullOr(Schema.String),
  chatId: Schema.NullOr(Schema.String),
  at: Schema.String,
});
export type MemoryUse = typeof MemoryUse.Type;

const NoteSource = Schema.Struct({
  workId: Schema.NullOr(Schema.String),
  runId: Schema.NullOr(Schema.String),
  stepId: Schema.NullOr(Schema.String),
  chatId: Schema.NullOr(Schema.String),
});

/** One memory on the memory page. In `source`, `null` means that we do not know. */
export const MemoryRow = Schema.Struct({
  memoryId: Schema.String,
  kind: NoteKind,
  text: Schema.String,
  by: NoteAuthor,
  confirmed: Schema.Boolean,
  /** A file it names changed since it was saved. `changedFiles` says which. */
  maybeOutdated: Schema.Boolean,
  changedFiles: Schema.Array(Schema.String),
  files: Schema.Array(Schema.String),
  savedAt: Schema.String,
  source: NoteSource,
  uses: Schema.Array(MemoryUse),
  /** What the person wrote about it themselves. Missing when nothing of theirs is known. */
  quote: Schema.optionalKey(Schema.String),
});
export type MemoryRow = typeof MemoryRow.Type;

/** A memory as one step was given it. */
export const GivenMemory = Schema.Struct({
  memoryId: Schema.String,
  text: Schema.String,
  confirmed: Schema.Boolean,
  maybeOutdated: Schema.Boolean,
  /** The person's own words, which the step was told in place of `text`. */
  quote: Schema.optionalKey(Schema.String),
  kind: Schema.optionalKey(NoteKind),
  by: Schema.optionalKey(NoteAuthor),
  /** Where it was written down. `null` means that we do not know. */
  source: Schema.optionalKey(NoteSource),
});
export type GivenMemory = typeof GivenMemory.Type;
