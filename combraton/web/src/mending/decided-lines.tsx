// What became of the proposals of a work, as lines of its chat. An applied one can be taken back there.
import { agentNames, keysHidden } from "@combraton/drawing";
import type { CallError, ProposalInList, ProposalState, WorkView } from "@combraton/drawing/views";
import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import { useCallback, useState } from "react";

import { timeOf } from "../ask/time.ts";
import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useNow } from "../parts/use-now.ts";
import { useAnswer } from "../use-answer.ts";
import { useSend } from "../use-send.ts";
import { TakeBackBox } from "./proposal-box.tsx";
import { newsFor } from "./use-proposal.ts";

type Decided = Exclude<ProposalState, "open">;
type DecidedProposal = ProposalInList & { readonly state: Decided };

const says: Readonly<Record<Decided, (agent: string) => string>> = {
  applied: (agent) => `You applied what ${agent} proposed.`,
  takenBack: (agent) => `You took back what ${agent} had proposed.`,
  dismissed: (agent) => `You discarded what ${agent} proposed.`,
  replaced: (agent) => `A newer proposal took the place of one by ${agent}.`,
  unknown: () => "Nobody knows whether this was done. Look at the log.",
};

const detailNames: Readonly<Record<Decided, string>> = {
  applied: "What it changed",
  takenBack: "What it had changed",
  dismissed: "What it would have changed",
  replaced: "What it would have changed",
  unknown: "What it may have changed",
};

const isDecided = (one: ProposalInList): one is DecidedProposal => one.state !== "open";

/** What became of the proposals of a work. */
export interface DecidedNow {
  /** Those that are not open any more, the newest first. Empty until they are read. */
  readonly proposals: readonly DecidedProposal[];
  /** Why they could not be read. */
  readonly problem: CallError | null;
  /** Reads them again, after a decision of which the work itself says nothing. */
  readonly again: () => void;
}

/** Reads what became of the proposals of a work, and reads it again when that can have changed. */
export function useDecided(work: WorkView): DecidedNow {
  const { listProposals } = useCalls();
  const [looks, setLooks] = useState(0);
  const { workId, proposal } = work;
  const ask = useCallback(() => listProposals({ workId }), [listProposals, workId]);
  const { value, problem } = useAnswer(ask, `${newsFor(work)} ${proposal?.proposalId} ${looks}`);
  return {
    proposals: value?.proposals.filter(isDecided) ?? [],
    problem,
    again: () => setLooks((before) => before + 1),
  };
}

// Nobody can say that it was not done, so it is not called open. It can still be put away.
function PutAway({
  proposalId,
  onDone,
}: {
  readonly proposalId: string;
  readonly onDone: () => void;
}) {
  const { dismissProposal } = useCalls();
  const { off, problem, send } = useSend();
  return (
    <>
      <Button
        size="small"
        disabled={off}
        onClick={() =>
          void send(() => dismissProposal({ proposalId })).then((isDone) =>
            isDone ? onDone() : undefined,
          )
        }
      >
        Discard
      </Button>
      {problem ? <ProblemNote problem={problem} /> : null}
    </>
  );
}

/** What the person decided about a proposal, and when, with the way back where there is one. */
export function DecidedLine({
  work,
  proposal: { proposalId, state, agent, decidedAt, changes },
  onDecided,
}: {
  readonly work: WorkView;
  readonly proposal: DecidedProposal;
  readonly onDecided: () => void;
}) {
  const now = useNow(true, 60_000);
  const [isTakingBack, setTakingBack] = useState(false);
  const Icon = state === "unknown" ? TriangleAlertIcon : CheckIcon;
  return (
    <div className="flex flex-col gap-2.25">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-y py-2 text-[0.8125rem] leading-4.5 text-muted-foreground">
        <Icon aria-hidden className="size-4 shrink-0" />
        {decidedAt === null ? null : <time dateTime={decidedAt}>{timeOf(decidedAt, now)}</time>}
        <p className="min-w-0 flex-[1_1_10rem] text-foreground">{says[state](agentNames[agent])}</p>
        {state === "applied" ? (
          // It only opens what would happen. It stays, so that the keyboard keeps its place.
          <Button
            size="small"
            aria-expanded={isTakingBack}
            onClick={() => setTakingBack(!isTakingBack)}
          >
            {isTakingBack ? "Leave it as it is" : "Take it back"}
          </Button>
        ) : null}
        {state === "unknown" && decidedAt === null ? (
          <PutAway proposalId={proposalId} onDone={onDecided} />
        ) : null}
        <details className="basis-full">
          <summary className="cursor-pointer">{detailNames[state]}</summary>
          <ul className="mt-1 flex list-disc flex-col gap-1 ps-4.5">
            {changes.map((change) => (
              <li key={change} className="wrap-anywhere">
                {keysHidden(change)}
              </li>
            ))}
          </ul>
        </details>
      </div>
      {state === "applied" && isTakingBack ? <TakeBackBox {...{ work, proposalId }} /> : null}
    </div>
  );
}
