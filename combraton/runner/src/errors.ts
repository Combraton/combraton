import { Trouble } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/**
 * Why the runner could not do what it was asked. "notFound": no such run, step or request.
 * "notNow": it was answered or ended already. `message` is one plain sentence for the person.
 */
export class RunnerError extends Schema.TaggedError<RunnerError>()("RunnerError", {
  why: Schema.Literals([...Trouble.literals, "notFound", "notNow", "failed"]),
  message: Schema.String,
  /** What a command printed, for the person to read. `null` when no command was the problem. */
  output: Schema.NullOr(Schema.String).pipe(Schema.withConstructorDefault(Effect.succeed(null))),
  /** The agent did not start, because it would be told more than the app can send. */
  isTooLong: Schema.optionalKey(Schema.Literal(true)),
  /** What went wrong underneath, for the log and never for the screen. */
  cause: Schema.optionalKey(Schema.Defect()),
}) {}
