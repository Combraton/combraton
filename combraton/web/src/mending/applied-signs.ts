// "Added 10:39" on a card: what a proposal really did with this step, as long as the step is still as the
// proposal made it and has not begun. The server says which ones are.
import type { RunView } from "@combraton/drawing/views";
import { use } from "react";

import { timeOrDay } from "../ask/time.ts";
import { useNow } from "../parts/use-now.ts";
import type { CardSign } from "./change-sign.tsx";
import { OpenProposalContext } from "./open-proposal.tsx";
import type { DecidedProposal } from "./use-decided.ts";

const words = { added: "Added", changed: "Changed" } as const;

/**
 * The signs of the drawing of this run, or of a draft without one. Only proposals for this drawing count,
 * and of two that changed a step the newer one. `proposals` come with the newest first.
 */
export function appliedSigns(
  proposals: readonly DecidedProposal[],
  run: Pick<RunView, "runId" | "steps" | "endedAt"> | null,
  now: number,
): ReadonlyMap<string, CardSign> {
  const signs = new Map<string, CardSign>();
  const begun = new Set(
    run?.steps.filter((step) => step.startedAt !== null).map(({ stepId }) => stepId),
  );
  for (const { state, runId, decidedAt, steps = [], asMade = [] } of proposals) {
    if (state !== "applied" || runId !== (run?.runId ?? null) || decidedAt === null) continue;
    // Applied after the end of the run, it is in the drawing of the next one and not in this.
    if (run?.endedAt && Date.parse(run.endedAt) <= Date.parse(decidedAt)) continue;
    for (const { stepId, what } of steps) {
      // Undone, or written anew by hand, the step is not what was applied any more.
      if (what === "removed" || !asMade.includes(stepId)) continue;
      if (begun.has(stepId) || signs.has(stepId)) continue;
      signs.set(stepId, { look: "done", says: `${words[what]} ${timeOrDay(decidedAt, now)}` });
    }
  }
  return signs;
}

const unread = { proposals: [], problem: null };

/** Gives the signs for the drawing of a run, or of a draft. None where a page knows no proposals. */
export function useAppliedSigns(): (run: RunView | null) => ReadonlyMap<string, CardSign> {
  const { proposals: known, problem } = use(OpenProposalContext)?.decided ?? unread;
  // What was read before the last change says nothing about the steps of now.
  const proposals = problem === null ? known : [];
  // Tomorrow the day stands there.
  const now = useNow(proposals.length > 0, 60_000);
  return (run) => appliedSigns(proposals, run, now);
}
