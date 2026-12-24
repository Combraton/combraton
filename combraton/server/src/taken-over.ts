// The cards of a second path for the steps that it took over from the first one.
import type { Step } from "@combraton/drawing";

import { happen } from "./happen.ts";
import { change, type Progress, stepOf } from "./progress.ts";
import type { RunPlan } from "./records.ts";

const checkLines = {
  done: "Passed on the first path, not run here.",
  other: "Did not pass on the first path, not run here.",
};

/** What the card says. A command proves nothing about files that it did not run on. */
const lineOf = (step: Step | undefined, line: string, state: string) => {
  if (step?.kind !== "check") return line;
  return state === "done" ? checkLines.done : checkLines.other;
};

/** Shows the steps that a run took over as they ended there. Nothing of them happened in this run. */
export function takeOver(progress: Progress, { reused, taken }: RunPlan): void {
  // As if they had happened here, so that a review and a failed check mean the same as they did.
  for (const event of taken?.events ?? []) happen(progress, event);
  for (const { stepId, result, chatId } of reused) {
    const view = progress.steps.get(stepId);
    const state = view?.state === "failed" ? "failed" : "done";
    if (state === "failed") progress.letThrough.add(stepId);
    change(progress, stepId, {
      state,
      line: lineOf(stepOf(progress, stepId), view?.line || result, state),
      round: 0,
      chatId,
      startedAt: null,
      endedAt: null,
      proved: false,
      warning: null,
      cost: null,
      reused: true,
    });
  }
}
