// The one way in which a new path starts from a step, with what the person changed for it.
import type { Step } from "@combraton/drawing";
import type { BranchKind, GivenChange, RunView } from "@combraton/drawing/views";
import { useCallback } from "react";

import { useCalls } from "../calls.ts";
import { newsOf } from "../receipt/words.ts";
import { sortDrafts } from "../step/given-cards.tsx";
import { changesFrom, type KeptChanges } from "../step/kept-changes.ts";
import { type Answered, useAnswer } from "../use-answer.ts";
import type { Who } from "./who-field.tsx";

interface Wish {
  readonly kind: BranchKind;
  readonly note: string;
  readonly by: Who | null;
  readonly changes: readonly GivenChange[];
}

/** Starts the path and gives its id. What was kept for the step went along with a "redo". */
export function useStartPath(run: RunView, step: Step, kept: Pick<KeptChanges, "drop">) {
  const { branchFrom } = useCalls();
  return async ({ kind, note, by, changes }: Wish): Promise<string> => {
    const more = changes.length === 0 ? {} : { changes };
    const from = { runId: run.runId, stepId: step.id, kind };
    const made = await branchFrom({ ...from, note: note.trim(), by, ...more });
    if (kind === "redo") kept.drop();
    return made.runId;
  };
}

/**
 * The kept changes of a step that can go along, where the tab "Given" is not there to ask. `null`
 * until the server has said what the step was given in its latest round.
 */
export function useChangesToSend(
  run: RunView,
  step: Step,
  { drafts }: Pick<KeptChanges, "drafts">,
): Answered<readonly GivenChange[]> {
  const { stepDetails } = useCalls();
  const { runId } = run;
  const hasChanges = changesFrom(drafts).length > 0;
  const ask = useCallback(
    () =>
      hasChanges ? stepDetails({ runId, stepId: step.id, round: null }) : Promise.resolve(null),
    [hasChanges, stepDetails, runId, step.id],
  );
  const { value, problem } = useAnswer(ask, newsOf(run));
  if (!hasChanges) return { value: [], problem: null };
  return { value: value && changesFrom(sortDrafts(value, drafts).given), problem };
}
