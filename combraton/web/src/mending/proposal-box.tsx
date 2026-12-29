// A change that an agent proposed for a drawing that has not run. Only the person's press on "Apply"
// changes anything, and it does exactly what stands here: the server gets the name of what was shown.
import type { OpenProposal, Proposal, WorkView } from "@combraton/drawing/views";
import { LightbulbIcon } from "lucide-react";
import { use, useCallback, useState } from "react";

import type { Command } from "../bars/read-commands.ts";
import { useCalls } from "../calls.ts";
import { whyNotSent } from "../edit/saving-words.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { NoteBox } from "../parts/note-box.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useAnswer } from "../use-answer.ts";
import { type Sending, useSend } from "../use-send.ts";
import { RunPressedContext } from "../work/use-start-run.ts";
import { WhatItDoes, WhyProposed } from "./proposal-words.tsx";
import { useReadFirst } from "./use-read-first.ts";

interface ShownProps {
  readonly work: WorkView;
  readonly proposal: Proposal;
  readonly sending: Sending;
  /** Reads the proposal again: after a refused press it may do something else. */
  readonly onAgain: () => void;
}

const none: readonly Command[] = [];

// "Apply". The commands in it are read first, by the same rule as before Run.
function Apply({ work, proposal, sending, onAgain }: ShownProps) {
  const { applyProposal } = useCalls();
  const { giveUp } = use(RunPressedContext);
  const edits = useDrawingEdits(work);
  const { proposalId, can, cannot } = proposal;
  const askFirst = useReadFirst(
    can?.commands.map(({ stepId, command }) => ({ stepId, text: command })) ?? none,
  );
  const [isAsked, setAsked] = useState(false);
  if (can === null) return null;
  const unsent = whyNotSent(edits);
  const apply = async () => {
    // What the server sends next is the person's own doing, so Undo takes it back.
    edits.store.pressed(true);
    try {
      await applyProposal({ proposalId, seen: can.seen });
    } catch (error) {
      edits.store.pressed(false);
      onAgain();
      throw error;
    }
  };
  const press = () => {
    giveUp();
    const isRead = askFirst();
    setAsked(!isRead);
    if (isRead) void sending.send(apply);
  };
  const said = isAsked ? "Read the commands first. Then press Apply again." : null;
  return (
    <>
      <Button
        size="small"
        look="main"
        disabled={sending.off || unsent !== null}
        onClick={({ detail }) => detail < 2 && press()}
      >
        {cannot === null ? "Apply" : "Apply this part"}
      </Button>
      <span role="status" className="order-last text-soft">
        {unsent ?? said ?? "It starts nothing, and Undo takes it back."}
      </span>
    </>
  );
}

function Shown(props: ShownProps) {
  const { proposal, sending } = props;
  const { dismissProposal } = useCalls();
  const { proposalId, agent, state, decidedAt, why, asked, can, cannot } = proposal;
  const isOpen = state === "open";
  return (
    <div className="flex flex-col gap-3 pt-1">
      <WhyProposed agent={agentNames[agent]} why={why} asked={asked} />
      {state === "unknown" ? <p>Nobody knows whether this was done. Look at the log.</p> : null}
      {isOpen && cannot ? (
        <p className="wrap-anywhere">
          {cannot.message} {cannot.nextAction}
        </p>
      ) : null}
      {isOpen && can ? <WhatItDoes can={can} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        {isOpen ? <Apply {...props} /> : null}
        {isOpen || decidedAt === null ? (
          <Button
            size="small"
            disabled={sending.off}
            onClick={() => void sending.send(() => dismissProposal({ proposalId }))}
          >
            Discard
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function OpenOne({ work, open }: { readonly work: WorkView; readonly open: OpenProposal }) {
  const { showProposal } = useCalls();
  const sending = useSend();
  const [looks, setLooks] = useState(0);
  const { proposalId, agent } = open;
  const ask = useCallback(() => showProposal({ proposalId }), [showProposal, proposalId]);
  const { value, problem } = useAnswer(ask, `${work.version} ${looks}`);
  return (
    <section
      aria-label="A proposed change"
      data-part="proposal"
      className="flex flex-col gap-2 border-b py-3.25 text-[0.8125rem]"
    >
      <NoteBox
        look="working"
        sign={<LightbulbIcon />}
        title={`${agentNames[agent]} proposes a change. Nothing is changed yet.`}
      >
        {value === null && problem === null ? <p>Reading it…</p> : null}
        {value === null ? null : (
          <Shown
            work={work}
            proposal={value}
            sending={sending}
            onAgain={() => setLooks((before) => before + 1)}
          />
        )}
      </NoteBox>
      {problem ? <ProblemNote problem={problem} /> : null}
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </section>
  );
}

/** The open proposal of a draft, with the two buttons that decide it. Nothing without one. */
export function ProposalBox({ work }: { readonly work: WorkView }) {
  const { proposal: open } = work;
  return open ? <OpenOne key={open.proposalId} work={work} open={open} /> : null;
}
