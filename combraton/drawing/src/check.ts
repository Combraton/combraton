import * as Schema from "effect/Schema";

import { emptyBlanks, fillBlanks, filledLength, unseenInAnswers } from "./blanks.ts";
import { readWorkflow } from "./read.ts";
import { rules } from "./rules.ts";
import { askBeforeRisk } from "./rules/risk.ts";
import { quoted } from "./words.ts";
import { Workflow } from "./workflow.ts";

/** The number of a rule. 0: it can be read. 1 to 13: it is well formed. 14 to 17: easy to read. 18: nothing is hidden. 19: a model belongs to its agent, 20: an effort belongs to its model, which only the server can find. */
export const RuleId = Schema.Literals([
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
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

const isReadingRule = (rule: RuleId) => rule >= 14 && rule <= 17;

/**
 * Reads what an agent, a file or an edit by hand gives us, and says what is wrong with it.
 * Reading rules are "mustFix" for an agent's drawing and "look" for a person's.
 */
export function checkWorkflow(input: unknown, author: "agent" | "person"): CheckResult {
  const { workflow, problems: unreadable } = readWorkflow(input);
  const levelOf = (rule: RuleId, isHint = isReadingRule(rule)) =>
    author === "person" && isHint ? "look" : "mustFix";
  const problems: readonly Problem[] =
    workflow === null
      ? unreadable.map((problem) => ({ ...problem, level: levelOf(problem.rule) }))
      : rules.flatMap(({ number, check }) =>
          check(workflow).map(({ stepId, text, isHint }) => {
            return { rule: number, stepId, text, level: levelOf(number, isHint) };
          }),
        );
  return { workflow, problems, canRun: problems.every(({ level }) => level === "look") };
}

// Longer than any drawing that a person can read.
const LONGEST_ANSWERS = 1_000_000;

/**
 * What the person's answers do to a drawing. Ask this before a run. It may start when nothing in the
 * list is "mustFix". A "look" is worth showing: an answer that seems to ask an agent for publishing,
 * deploying or deleting. The person wrote it, so it does not stop them.
 */
export function problemsWithValues(
  workflow: Workflow,
  values: Readonly<Record<string, string>>,
): readonly Problem[] {
  if (filledLength(workflow, values) > LONGEST_ANSWERS) {
    const text = "With your answers in its blanks, this drawing is too long to run.";
    return [{ rule: 11, level: "mustFix", stepId: null, text }];
  }
  const unseen = unseenInAnswers(workflow, values);
  // A filled text may hold {{x}} that the person wrote. That is their text and no blank.
  const filled = checkWorkflow(fillBlanks(workflow, unseen.values), "person").problems.filter(
    ({ rule, level }) => rule !== 11 && level === "mustFix",
  );
  const risky = filled.some(({ rule }) => rule === askBeforeRisk.number);
  const asksItself = new Set(
    (risky ? askBeforeRisk.check(workflow) : []).map(({ stepId }) => stepId),
  );
  const told = filled.map((problem): Problem => {
    const step = workflow.steps.find(({ id }) => id === problem.stepId);
    const byAnswer = step?.kind === "agent" && !asksItself.has(step.id);
    if (problem.rule !== askBeforeRisk.number || !byAnswer) return problem;
    return {
      ...problem,
      level: "look",
      text: `Your answer seems to ask for publishing, deploying or deleting. ${quoted(step.name)} then does it without asking you again.`,
    };
  });
  return [...emptyBlanks(workflow, values), ...unseen.problems, ...told];
}
