// What the page of one project shows of its work, beside the rows that the sidebar has already.
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { NoteKind } from "./memory-view.ts";
import { PathName, StepView } from "./run-view.ts";

/** A drawing without its words: enough for a very small picture of it. */
export const SmallDrawing = Schema.Struct({
  steps: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      kind: Schema.Literals(["agent", "review", "check", "question"]),
      after: Schema.Array(Schema.String),
    }),
  ),
  loops: Schema.Array(Schema.Struct({ from: Schema.String, backTo: Schema.String })),
});
export type SmallDrawing = typeof SmallDrawing.Type;

/** One path of a piece of work, and how its steps are. */
export const SmallRun = Schema.Struct({
  path: PathName,
  startedAt: Schema.String,
  workflow: SmallDrawing,
  steps: Schema.Array(
    StepView.mapFields(Struct.pick(["stepId", "state", "proved", "reused", "startedAt"])),
  ),
});
export type SmallRun = typeof SmallRun.Type;

/** A note of earlier work that an agent of this one was really given, in the words it got then. */
export const NoteFromWork = Schema.Struct({
  /** The work that it came out of. */
  workId: Schema.String,
  memoryId: Schema.String,
  kind: NoteKind,
  /** Whether the words are what the person said. Then what the agent of the note wrote was not told. */
  isPersons: Schema.Boolean,
  text: Schema.String,
});
export type NoteFromWork = typeof NoteFromWork.Type;

/** One piece of work on the page of its project. What changes all the time is in its row. */
export const ProjectWork = Schema.Struct({
  workId: Schema.String,
  /** Its beginning, when it is long. */
  goal: Schema.String,
  /** The drawing of work that never ran. `null` while there is none, and when there are `runs`. */
  workflow: Schema.NullOr(SmallDrawing),
  /** The same runs as in its `WorkView`. */
  runs: Schema.Array(SmallRun),
  /** Whether a path of it is in the person's folder. What stands below is of that one then. */
  merged: Schema.Boolean,
  /** Whether an agent of it may change files. Without one there is nothing to merge. */
  changesFiles: Schema.Boolean,
  /** How many commands of the drawing are to prove it. */
  checks: Schema.Int,
  /** Those of them that passed on the files as they are. */
  proved: Schema.Array(Schema.Struct({ name: Schema.String, command: Schema.String })),
  /** What the last agent said that it did, in one line. `null` when none said anything. */
  result: Schema.NullOr(Schema.String),
  /** Only for work that is not over. */
  given: Schema.Array(NoteFromWork),
});
export type ProjectWork = typeof ProjectWork.Type;
