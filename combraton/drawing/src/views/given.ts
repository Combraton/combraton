import * as Schema from "effect/Schema";

/** The new words of the person, or `null` when they left the part out. */
const NewText = Schema.NullOr(Schema.String);

/**
 * One thing that the person changed of what a step is given, before it runs again on a second path.
 * A note from memory can only be left out. `text` then is what it said, to show it later.
 */
export const GivenChange = Schema.Union([
  Schema.Struct({ part: Schema.Literal("brief"), text: NewText }),
  Schema.Struct({ part: Schema.Literal("goal"), text: NewText }),
  Schema.Struct({ part: Schema.Literal("handOff"), stepId: Schema.String, text: NewText }),
  Schema.Struct({
    part: Schema.Literal("memory"),
    memoryId: Schema.String,
    text: Schema.String,
  }),
]);
export type GivenChange = typeof GivenChange.Type;

/**
 * One part of what a step was told in one round. "note" is what the person said to this step when the
 * path began, and "said" are all their other words. "sentBack" is what a later step found wrong. What
 * the app tells every agent is not here.
 */
export const GivenPart = Schema.Struct({
  part: Schema.Literals(["brief", "goal", "note", "handOff", "sentBack", "said"]),
  /** The step that handed it on or sent the work back. */
  from: Schema.optionalKey(Schema.String),
  /** The question that these words answered. */
  asked: Schema.optionalKey(Schema.String),
  /** What the step was told. For a part that was left out, what it would have been told. */
  text: Schema.String,
  /** What the person did to it before this path. Missing when nothing. */
  change: Schema.optionalKey(Schema.Literals(["rewritten", "leftOut"])),
});
export type GivenPart = typeof GivenPart.Type;
