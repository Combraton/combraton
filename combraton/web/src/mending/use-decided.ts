// What became of the proposals of a work. The chat, the Plan and the drawing say it from the same list.
import type { CallError, ProposalInList, ProposalState, WorkView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { useAnswer } from "../use-answer.ts";
import { listedWithoutKeys } from "../work/work-without-keys.ts";
import { newsFor } from "./use-proposal.ts";

/** A proposal that is not open any more. */
export interface DecidedProposal extends Omit<ProposalInList, "state"> {
  readonly state: Exclude<ProposalState, "open">;
}

/** All of a work that are not open any more. */
export interface DecidedNow {
  /** The newest first. Empty until they are read. */
  readonly proposals: readonly DecidedProposal[];
  /** Why they could not be read. */
  readonly problem: CallError | null;
  /** Reads them again, after a decision of which the work itself says nothing. */
  readonly again: () => void;
}

const isDecided = (one: ProposalInList): one is DecidedProposal => one.state !== "open";
const none = { proposals: [] };

/** Reads the decided proposals, and again when they can have changed. `isWorkflow` is no normal chat. */
export function useDecided(work: WorkView, isWorkflow: boolean): DecidedNow {
  const { listProposals } = useCalls();
  const [looks, setLooks] = useState(0);
  const { workId, proposal } = work;
  const ask = useCallback(
    () => (isWorkflow ? listProposals({ workId }) : Promise.resolve(none)),
    [listProposals, workId, isWorkflow],
  );
  const { value, problem } = useAnswer(ask, `${newsFor(work)} ${proposal?.proposalId} ${looks}`);
  return {
    proposals: value?.proposals.filter(isDecided).map(listedWithoutKeys) ?? [],
    problem,
    again: () => setLooks((before) => before + 1),
  };
}
