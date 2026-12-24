import { checkWorkflow, type Problem, problemsWithValues } from "@combraton/drawing";

import type { Drawing } from "./drawing-store.ts";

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
  return [...new Map(all.map((one) => [`${one.rule} ${one.stepId} ${one.text}`, one])).values()];
}
