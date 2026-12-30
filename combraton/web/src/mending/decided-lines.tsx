// What became of the proposals of a work, as lines of its chat. An applied one can be taken back there.
import { agentNames } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";

import { timeOf } from "../ask/time.ts";
import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useNow } from "../parts/use-now.ts";
import { useSend } from "../use-send.ts";
import { countWords } from "./change-sign.tsx";
import { useOpenProposal } from "./open-proposal.tsx";
import { TakeBackBox } from "./proposal-box.tsx";
import type { DecidedProposal } from "./use-decided.ts";
import { WhatItDid, whatItDid } from "./what-it-did.tsx";

type Says = Record<DecidedProposal["state"], (agent: string, steps: string | null) => string>;

const says: Readonly<Says> = {
  applied: (agent, steps) =>
    steps === null ? `You applied what ${agent} proposed.` : `You applied it: ${steps}.`,
  takenBack: (agent) => `You took back what ${agent} had proposed.`,
  dismissed: (agent) => `You discarded what ${agent} proposed.`,
  replaced: (agent) => `A newer proposal took the place of one by ${agent}.`,
  unknown: () => "Nobody knows whether this was done. Look at the log.",
};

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
  proposal: { proposalId, state, agent, decidedAt, changes, steps = [] },
  onDecided,
}: {
  readonly work: WorkView;
  readonly proposal: DecidedProposal;
  readonly onDecided: () => void;
}) {
  const now = useNow(true, 60_000);
  const [isTakingBack, setTakingBack] = useState(false);
  const { toHistory } = useOpenProposal();
  const counted = countWords(steps.map(({ what }) => what));
  const isCounted = state === "applied" && counted !== null;
  const Icon = state === "unknown" ? TriangleAlertIcon : CheckIcon;
  return (
    <div className="flex flex-col gap-2.25">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-y py-2 text-[0.8125rem] leading-4.5 text-muted-foreground">
        <Icon aria-hidden className="size-4 shrink-0" />
        {decidedAt === null ? null : <time dateTime={decidedAt}>{timeOf(decidedAt, now)}</time>}
        <p className="min-w-0 flex-[1_1_10rem] text-foreground">
          {says[state](agentNames[agent], counted)}
        </p>
        {isCounted ? (
          <Button size="small" look="quiet" onClick={toHistory}>
            Show in Plan
          </Button>
        ) : null}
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
        {/* The Plan says it, step by step. */}
        {isCounted ? null : <WhatItDid title={whatItDid[state]} lines={changes} />}
      </div>
      {state === "applied" && isTakingBack ? <TakeBackBox {...{ work, proposalId }} /> : null}
    </div>
  );
}
