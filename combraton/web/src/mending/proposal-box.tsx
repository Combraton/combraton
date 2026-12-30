// A change that an agent proposed for a drawing. Only the person's press on "Apply" changes anything, and
// it does exactly what stands here: the server gets the name of what was shown.
import { keysHidden } from "@combraton/drawing";
import type {
  CallError,
  OpenProposal,
  PressOfProposal,
  Proposal,
  WorkView,
} from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";
import { type ReactNode, use, useCallback, useLayoutEffect, useRef, useState } from "react";

import { useCalls } from "../calls.ts";
import { whyNotSent } from "../edit/saving-words.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { newsOf } from "../receipt/words.ts";
import { useAnswer } from "../use-answer.ts";
import { type Sending, useSend } from "../use-send.ts";
import { RunPressedContext } from "../work/use-start-run.ts";
import { proposalWithoutKeys } from "../work/work-without-keys.ts";
import { toReadIn } from "./proposal-facts.ts";
import { stepRowsOf } from "./proposal-rows.ts";
import { Notices, WhatItDoes, WhyProposed } from "./proposal-words.tsx";
import { useReadFirst, type WasRead } from "./use-read-first.ts";

interface BoxProps {
  readonly work: WorkView;
  /** Leads the person to the box in which they can say what they want instead. */
  readonly onSay: () => void;
  /** Called with the box once all of it stands there. */
  readonly onShown?: (box: HTMLElement) => void;
}

interface ShownProps extends Pick<BoxProps, "work" | "onSay"> {
  readonly proposal: Proposal;
  readonly applying: Sending;
  readonly discarding: Sending;
  /** Reads the proposal again: after a refused press it may do something else. */
  readonly onAgain: () => void;
}

const askedWords: Readonly<Record<WasRead, string | null>> = {
  read: null,
  unread: "Read all of it first. Then press Apply again.",
  tooLow:
    "This window is too small to read all of it. Make it larger, or its letters smaller. Then press Apply again.",
};

// "Apply these two" when the rest cannot be done any more.
function applyWords(can: PressOfProposal, isPart: boolean, work: WorkView): string {
  if (!isPart) return "Apply";
  const count = stepRowsOf(can, work.values).length;
  if (count === 1) return "Apply this one";
  return count === 2 ? "Apply these two" : "Apply this part";
}

// "Apply". All that it does is read first, by the same rule as before Run.
function Apply({
  work,
  proposal: { proposalId, cannot },
  can,
  applying,
  discarding,
  onAgain,
}: ShownProps & { readonly can: PressOfProposal }) {
  const { applyProposal } = useCalls();
  const { giveUp } = use(RunPressedContext);
  const edits = useDrawingEdits(work);
  const askFirst = useReadFirst(toReadIn(can));
  const [was, setWas] = useState<WasRead>("read");
  const unsent = whyNotSent(edits);
  // A run that goes on brings its new drawing by itself, and there Undo has nothing to do.
  const isOfWork = can.on === "draft" || can.on === "nextRun";
  const apply = async () => {
    // What the server sends next is the person's own doing, so Undo takes it back.
    if (isOfWork) edits.store.pressed(true);
    try {
      await applyProposal({ proposalId, seen: can.seen });
    } catch (error) {
      if (isOfWork) edits.store.pressed(false);
      onAgain();
      throw error;
    }
  };
  const press = () => {
    giveUp();
    const now = askFirst();
    setWas(now);
    if (now === "read") void applying.send(apply);
  };
  return (
    <>
      <Button
        look="main"
        disabled={applying.off || discarding.off || unsent !== null}
        onClick={({ detail }) => detail < 2 && press()}
      >
        {applyWords(can, cannot !== null, work)}
      </Button>
      <p role="status" className="order-last basis-full text-[0.8125rem] text-soft empty:hidden">
        {unsent ?? askedWords[was]}
      </p>
    </>
  );
}

// Why it is not all of the proposal, or why the last press did nothing.
function Banner({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex gap-2 border-b border-warning bg-warning/8 px-3.5 py-2.5 text-[0.8125rem] leading-4.5"
    >
      <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
      <div className="flex min-w-0 flex-col gap-0.5 wrap-anywhere">
        <p className="text-sm leading-5 font-semibold">{title}</p>
        {children}
      </div>
    </div>
  );
}

// After these the server did nothing. After any other failure nobody knows it here.
const isRefusal = ({ problem }: Sending) =>
  problem?.reason === "notNow" || problem?.reason === "cannotRun";

function Hindrance({ proposal, applying }: Pick<ShownProps, "proposal" | "applying">) {
  const { can, cannot, state } = proposal;
  if (state === "unknown") {
    return <Banner title="Nobody knows whether this was done.">Look at the log.</Banner>;
  }
  const { problem } = applying;
  const refused = isRefusal(applying) && problem ? keysHidden(problem.message) : null;
  const isPart = "Only a part of this can still be done.";
  const title = can === null ? "This cannot be done now." : isPart;
  if (refused === null) {
    return cannot === null ? null : (
      <Banner title={title}>
        <p>
          {cannot.message} {cannot.nextAction}
        </p>
      </Banner>
    );
  }
  return (
    <Banner title="Not applied.">
      <p>{refused}</p>
      {cannot === null ? <p>What stands here now is what Apply would do.</p> : null}
      {cannot === null ? null : (
        <p>
          {cannot.message === refused ? null : `${cannot.message} `}
          {cannot.nextAction}
        </p>
      )}
    </Banner>
  );
}

function Shown(props: ShownProps) {
  const { work, proposal, applying, discarding, onSay } = props;
  const { dismissProposal } = useCalls();
  const { proposalId, runId, agent, state, decidedAt, why, asked, can, hasMoved } = proposal;
  const isOpen = state === "open";
  const by = agentNames[agent];
  return (
    <>
      <Hindrance {...{ proposal, applying }} />
      {isOpen && hasMoved && can ? (
        <p className="border-b px-3.5 py-2.5 text-[0.8125rem] leading-4.5">
          The drawing has changed since {by} looked at it. What stands here is what Apply would do
          now.
        </p>
      ) : null}
      {isOpen && can ? <Notices notice={can.notice} /> : null}
      <WhyProposed agent={by} why={why} asked={asked} />
      {isOpen && can ? <WhatItDoes {...{ can, work, runId, by }} /> : null}
      <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.75">
        {isOpen && can ? <Apply {...props} can={can} /> : null}
        {isOpen || decidedAt === null ? (
          <Button
            disabled={applying.off || discarding.off}
            onClick={() => void discarding.send(() => dismissProposal({ proposalId }))}
          >
            Discard
          </Button>
        ) : null}
        <Button look="quiet" onClick={onSay}>
          Say it differently
        </Button>
      </div>
    </>
  );
}

// What can make the press do something else: another drawing, another run, or a step that began.
const newsFor = ({ version, state, runs }: WorkView) =>
  [version, state, ...runs.map((run) => `${run.plan} ${newsOf(run)}`)].join();

/** All of a proposal, read again as often as a press on it may do something else. */
function useProposal(work: WorkView, proposalId: string) {
  const { showProposal } = useCalls();
  const [looks, setLooks] = useState(0);
  const ask = useCallback(
    () => showProposal({ proposalId }).then(proposalWithoutKeys),
    [showProposal, proposalId],
  );
  const answered = useAnswer(ask, `${newsFor(work)} ${looks}`);
  return { ...answered, onAgain: () => setLooks((before) => before + 1) };
}

const Failure = ({ problem }: { readonly problem: CallError | null }) =>
  problem === null ? null : (
    <div className="border-b p-2.5">
      <ProblemNote problem={problem} />
    </div>
  );

function OpenOne({ work, open, onSay, onShown }: BoxProps & { readonly open: OpenProposal }) {
  const [applying, discarding] = [useSend(), useSend()];
  const { value, problem, onAgain } = useProposal(work, open.proposalId);
  const box = useRef<HTMLElement>(null);
  const isThere = value !== null;
  useLayoutEffect(() => {
    if (isThere && box.current) onShown?.(box.current);
  }, [isThere, onShown]);
  const unsure = isRefusal(applying) ? null : applying.problem;
  const isUntouched = (value?.state ?? "open") === "open" && !applying.sent && unsure === null;
  return (
    <section
      ref={box}
      aria-label="A proposed change"
      data-part="proposal"
      className="@container/proposal flex flex-col overflow-hidden rounded-xl border border-input bg-card shadow-xs"
    >
      <h3 className="border-b px-3.5 py-2.5 text-sm leading-5 font-semibold">
        A proposed change.{isUntouched ? " Nothing has changed yet." : null}
      </h3>
      <Failure problem={problem} />
      <Failure problem={unsure} />
      <Failure problem={discarding.problem} />
      {value === null && problem === null ? (
        <p className="px-3.5 py-2.5 text-[0.8125rem]">Reading it…</p>
      ) : null}
      {value === null ? null : (
        <Shown
          // Another content is another box: what was read of the old one says nothing about it.
          key={value.can?.seen ?? "nothing"}
          {...{ work, applying, discarding, onSay, onAgain }}
          proposal={value}
        />
      )}
    </section>
  );
}

/** The open proposal of a work, with the buttons that decide it. Nothing without one. */
export function ProposalBox(props: BoxProps) {
  const { proposal: open } = props.work;
  return open ? <OpenOne key={open.proposalId} {...props} open={open} /> : null;
}
