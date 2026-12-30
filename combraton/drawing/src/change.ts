import { describeStepChanges } from "./change-steps.ts";
import { describeOrderChanges } from "./change-order.ts";
import { isWriter, canProve, stepsBefore } from "./order.ts";
import { describeTextChanges } from "./change-texts.ts";
import { describeWaits } from "./change-waits.ts";
import { pairSteps, type Said } from "./change-words.ts";
import { asSentence } from "./words.ts";
import type { Workflow } from "./workflow.ts";

// Whether a command looks at the result: after a change of files, when there is one.
function isProved(workflow: Workflow): boolean {
  const before = stepsBefore(workflow);
  const writers = workflow.steps.filter(isWriter);
  return workflow.steps
    .filter(canProve)
    .some(({ id }) => writers.length === 0 || writers.some((w) => before.get(id)?.has(w.id)));
}

// Every change in words, the most important first.
function allSaid(before: Workflow, after: Workflow): readonly Said[] {
  const drawings = { before, after, pairs: pairSteps(before, after) };
  const lost = isProved(before) && !isProved(after);
  const said = [...describeStepChanges(drawings), ...describeOrderChanges(drawings)].map(
    (change): Said => {
      if (!lost || change.aboutProof !== true) return change;
      return {
        ...change,
        weight: 100,
        sentence: `${change.sentence}, so nothing proves the result`,
      };
    },
  );
  if (lost && !said.some(({ aboutProof }) => aboutProof)) {
    said.unshift({ weight: 100, sentence: "Nothing proves the result any more" });
  }
  return [...describeWaits(drawings), ...said].toSorted((one, other) => other.weight - one.weight);
}

/**
 * All that is different in another drawing, each in a sentence of its own, also in its names and texts.
 * Empty when only the order of the list is another one, or the spaces in a text.
 */
export const describeChanges = (before: Workflow, after: Workflow): readonly string[] => [
  ...allSaid(before, after).map(({ sentence }) => asSentence(sentence)),
  ...describeTextChanges(before, after),
];

/** Stands behind the sentence about the last change of a drawing when the goal was changed after it. */
export const goalChanged = "You changed the goal.";

/**
 * What an edit changes for the person, in one plain sentence such as "Codex now checks before Claude
 * builds." With more changes, the most important comes first and the others are counted. `null` when
 * the same will happen as before, such as after a new summary or a new name.
 */
export function describeChange(before: Workflow, after: Workflow): string | null {
  const [first, ...others] = allSaid(before, after).filter(({ follows }) => follows !== true);
  if (first === undefined) return null;
  if (others.length === 0) return asSentence(first.sentence);
  return `${first.sentence}, and ${others.length} more ${others.length === 1 ? "change" : "changes"}.`;
}
