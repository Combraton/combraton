import type { Step, Workflow } from "@combraton/drawing";
import type { RunView, StepView, WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { type ChatProblem, useHost, type WorkPlace } from "../host.ts";
import { SecondPath } from "../compare/second-path.tsx";
import { PathWord } from "../drawing/path-word.tsx";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import type { PlainChat } from "../work/plain-chat.ts";
import { shownWorkflow, stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { AgentBody, bodyLook, ChatTab, type Looking, theWholeChat } from "./agent-body.tsx";
import { CheckBody } from "./check-body.tsx";
import { RunChanges } from "./run-changes.tsx";
import { Status } from "./status.tsx";
import { StepPlan } from "./step-plan.tsx";

interface BodyProps {
  readonly run: RunView | null;
  readonly view: StepView | undefined;
  readonly step: Step;
  readonly workflow: Workflow;
  readonly values: WorkView["values"];
  readonly chatId: string | null;
  readonly who: string | null;
  readonly problems: readonly ChatProblem[];
  readonly whole: boolean;
  readonly plain: boolean;
  readonly folderRemoved: boolean;
  readonly looking: Looking;
  readonly onLook: (looking: Looking) => void;
}

// What has happened in the step: its chat, or its command. Before that there is only the plan.
function Body(props: BodyProps) {
  const { run, view, step, chatId, problems, whole, looking, onLook } = props;
  const who = props.who ?? "the agent";
  // A question that waits stands above already. What it is asked about belongs here.
  if (run && step.kind === "question" && view?.state === "needsYou") {
    return (
      <div className={`${bodyLook} border-t empty:hidden`}>
        <RunChanges run={run} />
      </div>
    );
  }
  const started = run && view && view.state !== "waiting" ? { run, view } : null;
  if (started && !props.plain) {
    const { runId } = started.run;
    if (step.kind === "agent" || step.kind === "review") {
      const { folderRemoved } = props;
      const chat = { who, problems, whole, folderRemoved };
      const about = { runId, view: started.view, ...chat, looking, onLook };
      return <AgentBody key={step.id} {...about} />;
    }
    if (step.kind === "check") {
      return (
        <div className={`${bodyLook} border-t`}>
          <CheckBody key={step.id} runId={runId} view={started.view} step={step} />
        </div>
      );
    }
  }
  // A normal chat, and the chat a piece of work started from, have nothing but their chat.
  if (chatId !== null) {
    return (
      <ChatTab
        chatId={chatId}
        who={who}
        ended={false}
        show={looking.show}
        problems={problems}
        whole={whole}
        asked={looking.asked}
        go={looking.go}
        onShow={(show) => onLook({ ...looking, tab: "chat", show, go: false })}
      />
    );
  }
  return (
    <div className={`${bodyLook} border-t`}>
      <StepPlan step={step} workflow={props.workflow} values={props.values} />
    </div>
  );
}

/**
 * Whether the folder is gone that the chat of a step worked in. A second path took chats over from the
 * first one, and the person's own chat that a first path began with worked in their own folder.
 */
function isFolderRemoved(
  runs: readonly RunView[],
  run: RunView,
  { stepId, reused }: StepView,
): boolean {
  if (!reused) return run.folderRemoved ?? false;
  const from = runs.find((one) => one.runId === run.branchedFrom?.runId);
  const before = from?.steps.find((one) => one.stepId === stepId);
  return from && before ? isFolderRemoved(runs, from, before) : false;
}

// The agent that works on a step. A normal chat knows its own, and it may be one no drawing knows.
function agentOf(step: Step | undefined, plainChat: PlainChat | null): string | null {
  if (plainChat) return agentNames[plainChat.agent];
  return step && "agent" in step ? agentNames[step.agent] : null;
}

interface PanelProps {
  readonly work: WorkView;
  /** `null` while the drawing has not run. */
  readonly run: RunView | null;
  readonly stepId: string;
  /** A normal chat that is shown as a drawing. */
  readonly plainChat?: PlainChat | null;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onClose: () => void;
}

type ContentProps = PanelProps & {
  readonly chatId: string | null;
  readonly problems: readonly ChatProblem[];
  readonly whole: boolean;
};

// Everything under the panel's title, which is as new as what went wrong in the chat.
function Content({
  chatId,
  problems,
  whole,
  work,
  run,
  stepId,
  plainChat = null,
  onPlace,
}: ContentProps) {
  const [looking, setLooking] = useState(theWholeChat);
  const workflow = shownWorkflow(work, run);
  const step = workflow?.steps.find((one) => one.id === stepId);
  const view = run?.steps.find((one) => one.stepId === stepId);
  const who = agentOf(step, plainChat);
  const plain = plainChat !== null;
  const folderRemoved = run && view ? isFolderRemoved(work.runs, run, view) : false;
  const shown = { run, view, chatId, who, problems, whole, plain, folderRemoved };
  return (
    <>
      {run && view ? (
        <Status
          {...{ work, run, view, step, who, problems, whole, plain, onPlace }}
          onProblems={() =>
            setLooking(({ asked }) => ({
              tab: "chat",
              show: "problems",
              asked: asked + 1,
              go: true,
            }))
          }
        />
      ) : null}
      {run && !plain ? (
        <SecondPath work={work} run={run} stepId={stepId} onPlace={onPlace} />
      ) : null}
      {workflow && step ? (
        <Body
          {...shown}
          {...{ step, workflow, looking }}
          values={work.values}
          onLook={setLooking}
        />
      ) : null}
    </>
  );
}

/**
 * What a click on a card opens: its state and result, the questions it has for the person, and
 * then its chat, changes and brief. Before the step has started it shows the plan.
 */
export function StepPanel(props: PanelProps) {
  const { work, run, stepId, onClose } = props;
  const { ChatProblems, openChat } = useHost();
  const view = run?.steps.find((one) => one.stepId === stepId);
  const from = work.startedFromChat;
  const chatId = view?.chatId ?? (from?.stepId === stepId ? from.chatId : null);
  const full =
    chatId === null ? null : (
      <Button look="quiet" size="small" onClick={() => openChat(chatId)}>
        Open full chat
      </Button>
    );
  const title = (
    <>
      {stepName(shownWorkflow(work, run), stepId)}
      <PathWord work={work} run={run} stepId={stepId} />
    </>
  );
  return (
    <SidePanel title={title} actions={full} onClose={onClose}>
      <ChatProblems chatId={chatId}>
        {(problems, whole) => <Content {...props} {...{ chatId, problems, whole }} />}
      </ChatProblems>
    </SidePanel>
  );
}
