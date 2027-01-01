// A change that an agent proposed for a drawing. Only the person's press on "Apply" changes anything, and
// it does exactly what stands here: the server gets the name of what was shown.
import type { CallError, Proposal, WorkView } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";
import {
  type ReactNode,
  type RefObject,
  use,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from "react";

import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { DrawingIcon } from "../parts/drawing-icon.tsx";
import { scrollIntoSight } from "../parts/into-sight.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { Hindrance, isRefusal, isUntouched } from "./hindrance.tsx";
import { OpenProposalContext, type OpenProposalNow } from "./open-proposal.tsx";
import { DiscardButton, PressButton } from "./proposal-press.tsx";
import { Notices, WhatItDoes, WhyProposed } from "./proposal-words.tsx";
import { type ProposalNow, useProposal } from "./use-proposal.ts";

const Failure = ({ problem }: { readonly problem: CallError | null }) =>
  problem === null ? null : (
    <div className="border-b p-2.5">
      <ProblemNote problem={problem} />
    </div>
  );

// What an agent wrote beside its change, and whether the drawing is another one since.
function OfAgent({ proposal }: { readonly proposal: Proposal }) {
  const { agent, state, can, hasMoved, why, asked } = proposal;
  const by = agentNames[agent];
  const isMoved = state === "open" && hasMoved && can !== null;
  // The server counts another goal too. Where the drawing is the one that the agent saw, it was that.
  const what = Equal.equals(proposal.before, can?.before)
    ? "The drawing or its goal"
    : "The drawing";
  return (
    <>
      {isMoved ? (
        <p className="border-b px-3.5 py-2.5 text-[0.8125rem] leading-4.5">
          {what} has changed since {by} looked at it. What stands here is what Apply would do now.
        </p>
      ) : null}
      {can ? <Notices notice={can.notice} /> : null}
      <WhyProposed agent={by} why={why} asked={asked} />
    </>
  );
}

const titles = { apply: "A proposed change.", takeBack: "What Take it back would do." } as const;

interface FrameProps {
  readonly box?: RefObject<HTMLElement | null>;
  readonly now: ProposalNow;
  readonly work: WorkView;
  /** Stands beside the title. */
  readonly beside?: ReactNode;
  /** The buttons beside the one that does it. */
  readonly children?: ReactNode;
}

// All that a press would do, with the button for it at its end.
function Box({ box, now, work, beside, children }: FrameProps) {
  const { way, value, problem, pressing, discarding } = now;
  const can = value?.can ?? null;
  return (
    <section
      ref={box}
      aria-label={way === "apply" ? "A proposed change" : "Take it back"}
      data-part="proposal"
      // What is read here counts for this press alone, also beside the box of another one.
      data-press={can?.seen}
      className="@container/proposal flex flex-col overflow-hidden rounded-xl border border-input bg-card shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2.5">
        <h3 className="text-sm leading-5 font-semibold">
          {titles[way]}
          {isUntouched(now) ? " Nothing has changed yet." : null}
        </h3>
        {beside}
      </div>
      <Failure problem={problem} />
      <Failure problem={isRefusal(pressing) ? null : pressing.problem} />
      <Failure problem={discarding.problem} />
      {value === null && problem === null ? (
        <p className="px-3.5 py-2.5 text-[0.8125rem]">Reading it…</p>
      ) : null}
      {value === null ? null : (
        <>
          <Hindrance proposal={value} now={now} />
          {way === "apply" ? <OfAgent proposal={value} /> : null}
          {way === "takeBack" && can ? <Notices notice={can.notice} /> : null}
          {can ? (
            <WhatItDoes
              {...{ can, work, way }}
              runId={value.runId}
              by={way === "apply" ? agentNames[value.agent] : null}
            />
          ) : null}
          {can || children ? (
            <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.75">
              {can ? <PressButton {...{ now, can, work }} /> : null}
              {children}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

// Leads to the row that a press on the drawing asked for.
function useWanted(
  box: RefObject<HTMLElement | null>,
  { wanted, onLed }: OpenProposalNow,
  isThere: boolean,
) {
  const lead = useEffectEvent((stepId: string) => {
    const row = box.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(stepId)}"]`);
    scrollIntoSight(row, { block: "start" });
    row?.focus({ preventScroll: true });
    onLed();
  });
  useEffect(() => {
    if (wanted !== null && isThere) lead(wanted);
  }, [wanted, isThere]);
}

interface BoxProps {
  readonly work: WorkView;
  /** Leads the person to the box in which they can say what they want instead. */
  readonly onSay: () => void;
  /** Called with the box once all of it stands there. */
  readonly onShown?: (box: HTMLElement) => void;
}

function OpenBox({ work, open, onSay, onShown }: BoxProps & { readonly open: OpenProposalNow }) {
  const { now, toDrawing, onBox } = open;
  const { value } = now;
  const box = useRef<HTMLElement>(null);
  const isThere = value !== null;
  const says = useEffectEvent(onBox);
  useLayoutEffect(() => {
    says(true);
    return () => says(false);
  }, []);
  useLayoutEffect(() => {
    if (isThere && box.current) onShown?.(box.current);
  }, [isThere, onShown]);
  useWanted(box, open, isThere);
  return (
    <Box
      {...{ box, now, work }}
      beside={
        toDrawing === null ? null : (
          <Button size="small" onClick={toDrawing}>
            <DrawingIcon />
            See it on the drawing
          </Button>
        )
      }
    >
      {value !== null && (value.state === "open" || value.decidedAt === null) ? (
        <DiscardButton now={now} />
      ) : null}
      <Button look="quiet" onClick={onSay}>
        Say it differently
      </Button>
    </Box>
  );
}

/** The open proposal of a work, with the buttons that decide it. Nothing without one. */
export function ProposalBox(props: BoxProps) {
  const open = use(OpenProposalContext);
  const { proposal } = props.work;
  return open && proposal ? <OpenBox key={proposal.proposalId} {...props} open={open} /> : null;
}

/** What it would do to take a proposal back that was applied, and the button that does it. */
export function TakeBackBox({
  work,
  proposalId,
}: {
  readonly work: WorkView;
  readonly proposalId: string;
}) {
  return <Box now={useProposal(work, proposalId, "takeBack")} work={work} />;
}
