import * as Schema from "effect/Schema";

import { emptyBlanks, fillBlanks } from "./blanks.ts";
import { readWorkflow } from "./read.ts";
import { rules } from "./rules.ts";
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

const FIRST_READING_RULE = 14;

/**
 * Reads what an agent, a file or an edit by hand gives us, and says what is wrong with it.
 * Reading rules are "mustFix" for an agent's drawing and "look" for a person's.
 */
export function checkWorkflow(input: unknown, author: "agent" | "person"): CheckResult {
  const { workflow, problems: unreadable } = readWorkflow(input);
  const found =
    workflow === null
      ? unreadable
      : rules.flatMap(({ number, check }) =>
          check(workflow).map(({ stepId, text }) => ({ rule: number, stepId, text })),
        );
  const problems = found.map((problem): Problem => {
    const hint = author === "person" && problem.rule >= FIRST_READING_RULE;
    return { ...problem, level: hint ? "look" : "mustFix" };
  });
  return { workflow, problems, canRun: problems.every(({ level }) => level === "look") };
}

/**
 * What still keeps a drawing from running with the person's answers in its blanks: an answer that
 * is missing, or one that breaks a rule, such as a command that publishes. Ask this before a run.
 */
export function problemsWithValues(
  workflow: Workflow,
  values: Readonly<Record<string, string>>,
): readonly Problem[] {
  // A filled text may hold {{x}} that the person wrote. That is their text and no blank.
  const filled = checkWorkflow(fillBlanks(workflow, values), "person").problems.filter(
    ({ rule, level }) => rule !== 11 && level === "mustFix",
  );
  return [...emptyBlanks(workflow, values), ...filled];
}
