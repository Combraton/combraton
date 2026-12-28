import {
  type CheckResult,
  checkWorkflow,
  type Problem,
  problemsWithValues,
  type Workflow,
} from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";

import type { Drawing, Edits } from "./drawing-store.ts";
import { whyNotSent } from "./saving-words.ts";

/** What tells two problems apart. */
export const problemKey = ({ rule, stepId, text }: Problem) => `${rule} ${stepId} ${text}`;

/**
 * Everything that is wrong with a drawing before a run, with the person's answers in its blanks. A
 * "mustFix" keeps it from running, a "look" is only worth showing.
 */
export function problemsBeforeRun({ workflow, values }: Drawing): readonly Problem[] {
  const all = [
    ...checkWorkflow(workflow, "person").problems,
    ...problemsWithValues(workflow, values),
  ];
  // The check with the answers finds much of what the check without them found.
  return [...new Map(all.map((one) => [problemKey(one), one])).values()];
}

/**
 * The models of other agents that were found in a drawing, and the efforts that a model does not offer,
 * as long as their steps still have them.
 * Only the server can find these.
 */
export function wrongModels(
  found: Pick<CheckResult, "workflow" | "problems">,
  now: Workflow,
): readonly Problem[] {
  const chosenIn = (workflow: Workflow | null, stepId: string | null) => {
    const step = workflow?.steps.find(({ id }) => id === stepId);
    if (!step || !("agent" in step) || !step.model) return null;
    return { model: `${step.agent} ${step.model}`, effort: step.effort };
  };
  return found.problems.filter(({ rule, stepId }) => {
    if (rule !== 19 && rule !== 20) return false;
    const [chosen, was] = [chosenIn(now, stepId), chosenIn(found.workflow, stepId)];
    if (chosen === null || chosen.model !== was?.model) return false;
    return rule === 19 || chosen.effort === was.effort;
  });
}

/** Everything that is wrong with a drawing, also what only the server can find. */
export const everyProblem = (work: WorkView, drawing: Drawing): readonly Problem[] => [
  ...problemsBeforeRun(drawing),
  ...wrongModels(work, drawing.workflow),
];

const answerMissing = ({ workflow, values }: Drawing) =>
  problemsWithValues(workflow, values).length > 0;

/** Why no agent can be asked to change this drawing now, or `null`. */
export function whyNotAsk(edits: Edits, drawing: Drawing): string | null {
  return whyNotSent(edits) ?? (answerMissing(drawing) ? "Fill in your answers first." : null);
}

/**
 * Why the drawing cannot run now, or `null`. Run sends only the number of the drawing that is on the
 * screen: `shown` is the one that the cards draw.
 */
export function whyNotRun(edits: Edits, drawing: Drawing, shown: number): string | null {
  const unsent = whyNotSent(edits);
  if (unsent) return unsent;
  // The answer to a save can be here before the drawing that it made.
  if (edits.version !== shown) return "Saving…";
  const [first, ...more] = problemsBeforeRun(drawing).filter(({ level }) => level === "mustFix");
  if (!first) return null;
  return more.length > 0 ? `${first.text} And ${more.length} more to mend.` : first.text;
}
