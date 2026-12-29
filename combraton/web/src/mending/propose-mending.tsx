// "Propose a mending": what no single step can mend goes to an agent in the workflow's chat. It only
// proposes a change of the drawing, and the person applies it.
import type { AgentId, Problem } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { use, useEffect } from "react";

import { useCalls } from "../calls.ts";
import type { ChatTurn } from "../chat-news.ts";
import { problemKey } from "../edit/checks.ts";
import { whyNotSent } from "../edit/saving-words.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { whyBusy } from "../edit/writing.ts";
import { type ReadyAgent, useHost } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";
import { RunPressedContext } from "../work/use-start-run.ts";
import { setAsked, useAsked } from "./asked.ts";

// Nobody has checked yet that Gemini only reads in that chat, so the server refuses it there.
function whoProposes({ drawnBy }: WorkView, agents: readonly ReadyAgent[]): AgentId | null {
  const able = agents.map(({ agent }) => agent).filter((agent) => agent !== "gemini");
  return able.find((agent) => agent === drawnBy?.agent) ?? able[0] ?? null;
}

interface MendingProps {
  readonly work: WorkView;
  readonly problem: Problem;
  /** Whether the proposal comes on this screen. Elsewhere this leads to it. */
  readonly isInPlan: boolean;
}

const wordsFor = ({ text }: Problem) =>
  `This keeps the workflow from running: “${text}” Please propose a change of the drawing that mends this, and leave everything else as it is.`;

// The button, and which agent gets it. It proposes for the drawing that the server has.
function Ask({ work, problem, turn }: MendingProps & { readonly turn: ChatTurn | null }) {
  const { agents } = useHost();
  const { askWorkflow } = useCalls();
  const { giveUp } = use(RunPressedContext);
  const { off, send, problem: refused } = useSend();
  const edits = useDrawingEdits(work);
  const agent = whoProposes(work, agents);
  if (agent === null) {
    return (
      <p>
        An agent can propose how to mend it when Claude Code or Codex is ready. Sign in to one of
        them in the settings.
      </p>
    );
  }
  const busy = whyBusy(work);
  const waits = busy === null ? whyNotSent(edits) : `${busy} now.`;
  const { workId } = work;
  const ask = () => {
    giveUp();
    const by = { agent, model: null };
    void send(async () => {
      await askWorkflow({ workId, words: wordsFor(problem), by });
      const turnBefore = turn?.id ?? null;
      setAsked(askWorkflow, workId, { about: problemKey(problem), agent, turnBefore });
    });
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="small"
          look="main"
          disabled={off || waits !== null}
          onClick={({ detail }) => detail < 2 && ask()}
        >
          Propose a mending
        </Button>
        <span className="text-soft">
          {waits ?? `${agentNames[agent]} does it. You see it before anything changes.`}
        </span>
      </div>
      {refused ? <ProblemNote problem={refused} /> : null}
    </>
  );
}

// The way to a proposal that waits for the person.
function IsThere({
  workId,
  agent,
  isInPlan,
}: {
  readonly workId: string;
  readonly agent: string;
  readonly isInPlan: boolean;
}) {
  const { openWork } = useHost();
  if (isInPlan) return <p>What {agent} proposes stands above.</p>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span>{agent} proposed a change.</span>
      <Button size="small" onClick={() => openWork(workId, { whole: "plan" })}>
        Read it in the Plan
      </Button>
    </div>
  );
}

// How far it is: nobody was asked, an agent is at work, or it has answered.
function Says({
  work,
  problem,
  isInPlan,
  turn,
}: MendingProps & { readonly turn: ChatTurn | null }) {
  const { openChat } = useHost();
  const { askWorkflow } = useCalls();
  const { workId, proposal, workflowChatId } = work;
  const asked = useAsked(askWorkflow, workId);
  const isAnswered = proposal !== undefined && asked !== null;
  useEffect(() => {
    if (isAnswered) setAsked(askWorkflow, workId, null);
  }, [isAnswered, askWorkflow, workId]);
  if (proposal) {
    return <IsThere workId={workId} agent={agentNames[proposal.agent]} isInPlan={isInPlan} />;
  }
  const isOver = turn?.isOver ?? true;
  const isWaiting = asked !== null && (turn?.id ?? null) === asked.turnBefore;
  if (!isOver || isWaiting) {
    const who = asked === null ? "An agent" : agentNames[asked.agent];
    return (
      <p role="status">
        {who} is at work in the chat of this workflow.
        {asked?.about === problemKey(problem)
          ? ` What it proposes comes ${isInPlan ? "here" : "in the Plan"}, and nothing changes before you apply it.`
          : ""}
      </p>
    );
  }
  return (
    <>
      {asked?.about === problemKey(problem) && workflowChatId !== undefined ? (
        <p className="flex flex-wrap items-center gap-2">
          {agentNames[asked.agent]} answered, and proposed nothing.
          <Button size="small" onClick={() => openChat(workflowChatId)}>
            Read its answer
          </Button>
        </p>
      ) : null}
      <Ask {...{ work, problem, isInPlan, turn }} />
    </>
  );
}

/** The way to a proposal for one problem, and how far it is. */
export function ProposeMending(props: MendingProps) {
  const { ChatTurnOf } = useHost();
  return (
    <ChatTurnOf chatId={props.work.workflowChatId ?? null}>
      {(turn) => (
        <div className="mt-1.5 flex flex-col gap-1.5">
          <Says {...props} turn={turn} />
        </div>
      )}
    </ChatTurnOf>
  );
}
