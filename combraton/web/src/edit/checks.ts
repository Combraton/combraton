import { checkWorkflow, type Problem, problemsWithValues } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";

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
 * The same with what only the server can find, such as a model that belongs to another agent. That
 * was said about the drawing that it has, so it counts only until the person changes something.
 */
export function everyProblem(work: WorkView, drawing: Drawing): readonly Problem[] {
  const own = problemsBeforeRun(drawing);
  if (!Equal.equals(work.workflow, drawing.workflow)) return own;
  const known = new Set(own.map(problemKey));
  return [...own, ...work.problems.filter((one) => !known.has(problemKey(one)))];
}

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
