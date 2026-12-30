// What became of the proposals of a work, as lines of its chat. An applied one can be taken back there.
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
import { inChat, type Told, whatItDid } from "./told.ts";
import { WhatItDid } from "./what-it-did.tsx";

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

const ShowInPlan = () => (
  <Button size="small" look="quiet" onClick={useOpenProposal().toHistory}>
    Show in Plan
  </Button>
);

const doubts = ["unknown", "backUnknown", "mayBeDone"];

/** One thing that happened to a proposal, and when, with the way back where there is one. */
export function DecidedLine({
  work,
  told,
  canTakeBack,
  onDecided,
}: {
  readonly work: WorkView;
  readonly told: Told;
  /** It is applied, and was not taken back since. */
  readonly canTakeBack: boolean;
  readonly onDecided: () => void;
}) {
  const now = useNow(true, 60_000);
  const [isTakingBack, setTakingBack] = useState(false);
  const { proposalId, what, at, changes, steps } = told;
  const counted = countWords(steps.map((step) => step.what));
  const isCounted = what === "applied" && counted !== null;
  const Icon = doubts.includes(what) ? TriangleAlertIcon : CheckIcon;
  return (
    <div className="flex flex-col gap-2.25">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-y py-2 text-[0.8125rem] leading-4.5 text-muted-foreground">
        <Icon aria-hidden className="size-4 shrink-0" />
        {at === null ? null : <time dateTime={at}>{timeOf(at, now)}</time>}
        <p className="min-w-0 flex-[1_1_10rem] wrap-anywhere text-foreground">
          {inChat(told, counted)}
        </p>
        {isCounted ? <ShowInPlan /> : null}
        {canTakeBack ? (
          // It only opens what would happen. It stays, so that the keyboard keeps its place.
          <Button
            size="small"
            aria-expanded={isTakingBack}
            onClick={() => setTakingBack(!isTakingBack)}
          >
            {isTakingBack ? "Leave it as it is" : "Take it back"}
          </Button>
        ) : null}
        {what === "unknown" ? <PutAway proposalId={proposalId} onDone={onDecided} /> : null}
        {/* The Plan says it, step by step, or the line above does. */}
        {isCounted || what === "backUnknown" ? null : (
          <WhatItDid title={whatItDid[what]} lines={changes} />
        )}
      </div>
      {canTakeBack && isTakingBack ? <TakeBackBox {...{ work, proposalId }} /> : null}
    </div>
  );
}
