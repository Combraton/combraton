// What the person decides in some of the calls: where a drawing comes from, and an answer.
import * as Schema from "effect/Schema";

import { AgentId, Workflow } from "../workflow.ts";

/** How a new piece of work gets its drawing: an agent draws it, or it is there already. */
export const StartFrom = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("agent"),
    agent: AgentId,
    model: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({
    kind: Schema.Literal("template"),
    templateId: Schema.String,
    values: Schema.Record(Schema.String, Schema.String),
  }),
  Schema.Struct({
    kind: Schema.Literal("workflow"),
    workflow: Workflow,
    /** What the person filled into its blanks before. */
    values: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  }),
]);
export type StartFrom = typeof StartFrom.Type;

/** Who does something from now on. Without `effort` the model takes its usual one. */
export const FromNowOn = Schema.NullOr(
  Schema.Struct({
    agent: AgentId,
    model: Schema.NullOr(Schema.String),
    effort: Schema.optionalKey(Schema.String),
  }),
);

/**
 * The person's answer to an open request. `index` counts the answers of a question from 0. "say" are
 * their own words instead of one of these, for a question with `canSay`: the work goes on with them.
 * "allowForRun" fits only a permission with `canAllowForRun`.
 */
export const RequestAnswer = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("choose"), index: Schema.Int }),
  Schema.Struct({ kind: Schema.Literal("say"), text: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("sendBack"), note: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("allow") }),
  Schema.Struct({ kind: Schema.Literal("allowForRun") }),
  Schema.Struct({ kind: Schema.Literal("refuse") }),
]);
export type RequestAnswer = typeof RequestAnswer.Type;
