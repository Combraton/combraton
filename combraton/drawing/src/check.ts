import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { Workflow } from "./workflow.ts";

/** The number of a rule. 0: it can be read. 1 to 13: it is well formed. 14 to 17: easy to read. */
export const RuleId = Schema.Literals([
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17,
]);
export type RuleId = typeof RuleId.Type;

/** One broken rule in words. A "mustFix" keeps the drawing from running, a "look" is a hint. */
export const Problem = Schema.Struct({
  rule: RuleId,
  level: Schema.Literals(["mustFix", "look"]),
  stepId: Schema.NullOr(Schema.String),
  text: Schema.String,
});
export type Problem = typeof Problem.Type;

/** What the checker says. `workflow` is `null` when the input could not be read at all. */
export const CheckResult = Schema.Struct({
  workflow: Schema.NullOr(Workflow),
  problems: Schema.Array(Problem),
  canRun: Schema.Boolean,
});
export type CheckResult = typeof CheckResult.Type;

// Without this, a field that we do not know would disappear and nobody would hear of it.
const readWorkflow = Schema.decodeUnknownResult(Workflow, { onExcessProperty: "error" });

/**
 * Reads what an agent, a file or an edit by hand gives us, and says what is wrong with it.
 * Reading rules are "mustFix" for an agent's drawing and "look" for a person's.
 * It knows only rule 0 so far: the input can be read and has no unknown field.
 */
export function checkWorkflow(input: unknown, _author: "agent" | "person"): CheckResult {
  const read = readWorkflow(input);
  if (Result.isSuccess(read)) return { workflow: read.success, problems: [], canRun: true };
  const text = `This is not a drawing we can read. ${read.failure.message}`;
  return {
    workflow: null,
    problems: [{ rule: 0, level: "mustFix", stepId: null, text }],
    canRun: false,
  };
}
