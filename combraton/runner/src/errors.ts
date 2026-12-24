import { Trouble } from "@combraton/drawing/views";
import * as Schema from "effect/Schema";

/** Why the runner could not do what it was asked. `message` is one plain sentence for the person. */
export class RunnerError extends Schema.TaggedError<RunnerError>()("RunnerError", {
  why: Trouble,
  message: Schema.String,
  /** What went wrong underneath, for the log and never for the screen. */
  cause: Schema.optionalKey(Schema.Defect()),
}) {}
