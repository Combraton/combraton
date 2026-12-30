// What of a copy still stands as it was written for the goal of the work that it was copied from. Nothing
// here knows the page.
import type { AgentStep, ReviewStep, Step } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";

import type { Command } from "../bars/read-commands.ts";
import { filled } from "../drawing/words.ts";
import type { Drawing } from "../edit/drawing-store.ts";

type Told = AgentStep | ReviewStep;

const isTold = (step: Step | undefined): step is Told =>
  step?.kind === "agent" || step?.kind === "review";

// Who starts from a template says the goal in its first blank. Its steps were written for any goal.
function isForAnyGoal({ origin, workflow, values, goal }: WorkView): boolean {
  const [first] = workflow?.blanks ?? [];
  const isAnswer = first !== undefined && values[first.id]?.trim() === goal.trim();
  return origin.kind === "template" || isAnswer;
}

/** Whether both have the same goal. */
export const hasOldGoal = (work: WorkView, old: WorkView): boolean =>
  work.goal.trim() === old.goal.trim();

// What a step tells its agent, and what it hands on, as the agent will get both.
const wordsOfStep = (step: Told, { workflow, values }: Drawing): readonly Command[] =>
  [step.brief, step.gives]
    .filter((text) => text.trim() !== "")
    .map((text) => ({ stepId: step.id, text: filled(text, workflow, values) }));

/** The words in the drawing of a copy that nobody has changed since they were written for the old goal. */
export function oldWords(work: WorkView, drawing: Drawing, old: WorkView): readonly Command[] {
  if (hasOldGoal(work, old) || isForAnyGoal(old)) return [];
  const before = new Map(old.workflow?.steps.map((step) => [step.id, step]));
  return drawing.workflow.steps.flatMap((step) => {
    const was = before.get(step.id);
    const isSame =
      isTold(step) && isTold(was) && step.brief === was.brief && step.gives === was.gives;
    return isSame ? wordsOfStep(step, drawing) : [];
  });
}

/** What to say of the answers that are the same as in the old work, or `null` when none is. */
export function takenOverWords({ workflow, values }: Drawing, old: WorkView): string | null {
  const isTaken = ({ id }: { readonly id: string }) =>
    Boolean(values[id]?.trim()) && values[id] === old.values[id];
  const count = workflow.blanks.filter(isTaken).length;
  if (count === 0) return null;
  const all = workflow.blanks.length;
  return `${count === all ? "Taken" : `${count} of ${all} taken`} over from the old work`;
}
