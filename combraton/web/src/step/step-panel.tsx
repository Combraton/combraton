import type { Step, Workflow } from "@combraton/drawing";
import type { RunView, StepDetails, StepView, WorkView } from "@combraton/drawing/views";
import { type ReactNode, useState } from "react";

import { type ChatProblem, ProjectContext, useHost, type WorkPlace } from "../host.ts";
import { SecondPath } from "../compare/second-path.tsx";
import { PathWord } from "../drawing/path-word.tsx";
import { stepPlace } from "../frame/head-words.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { StepMark } from "../parts/step-mark.tsx";
import type { PlainChat } from "../work/plain-chat.ts";
import { shownWorkflow, stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";
import {
  atTheFailure,
  bodyLook,
  ChatTab,
  isOver,
  type Looking,
  openTab,
  Recorded,
  stepInRun,
  StepTabs,
  theChanges,
  theWholeChat,
} from "./agent-body.tsx";
import { Permissions } from "./allowed.tsx";
import { CheckBody } from "./check-body.tsx";
import { NotStarted } from "./facts.tsx";
import { Failure } from "./failure.tsx";
import { Given } from "./given.tsx";
import { RunChanges } from "./run-changes.tsx";
import { Asks, Report, StepAbout, type StepOfRun, Stop } from "./status.tsx";
import { StepPlan } from "./step-plan.tsx";

interface BodyProps {
  readonly projectId: string;
  readonly run: RunView | null;
  readonly view: StepView | undefined;
  readonly step: Step;
  readonly workflow: Workflow;
  readonly values: WorkView["values"];
  readonly chatId: string | null;
  readonly who: string | null;
  readonly plain: boolean;
  readonly folderRemoved: boolean;
  readonly looking: Looking;
  readonly onLook: (looking: Looking) => void;
  readonly given: (details: StepDetails, isLatest: boolean) => ReactNode;
  readonly copy: ReactNode;
  readonly failure: ReactNode;
}

const isStarted = (view: StepView | undefined): view is StepView =>
  view !== undefined && view.state !== "waiting";

// An older version saved a question of an agent without its answers. Then only the chat has them.
const withButtons = ({ requests }: RunView) =>
  requests.flatMap((one) =>
    one.kind === "agentQuestion" && one.answers !== undefined ? [one.requestId] : [],
  );

// The chat of a step, or a normal chat, which belongs to no step.
function ChatOf({
  run,
  view,
  plain,
  ...props
}: BodyProps & { readonly chatId: string; readonly who: string }) {
  const { chatId, who, looking, onLook, folderRemoved, copy, failure } = props;
  const own = plain ? undefined : view;
  return (
    <ChatTab
      {...{ chatId, who, looking, onLook, folderRemoved, copy, failure }}
      stepOfRun={run && own ? stepInRun(run.runId, own) : null}
      ended={own !== undefined && isOver(own)}
      askedAbove={run ? withButtons(run) : []}
    />
  );
}

// What has happened in the step: its chat, or its command. Before that there is only the plan.
function Body(props: BodyProps) {
  const { run, view, step, chatId, looking, onLook, folderRemoved, given, copy, failure } = props;
  const who = props.who ?? "the agent";
  // A question that waits stands above already. What it is asked about belongs here.
  if (run && step.kind === "question" && view?.state === "needsYou") {
    return (
      <div className={`${bodyLook} empty:hidden`}>
        <RunChanges run={run} />
      </div>
    );
  }
  if (run && isStarted(view) && !props.plain) {
    if (step.kind === "check") {
      return (
        <div className={bodyLook}>
          <CheckBody key={step.id} runId={run.runId} view={view} step={step} />
        </div>
      );
    }
    const tab = openTab(view, looking);
    if (step.kind !== "question" && tab !== "chat") {
      return (
        <Recorded
          key={step.id}
          runId={run.runId}
          filesNews={run.filesNews}
          canOpen={!folderRemoved}
          {...{ view, tab, given, failure, copy }}
          comments={{
            canSend: !folderRemoved,
            onChat: () => onLook({ ...looking, tab: "chat", go: false }),
          }}
        />
      );
    }
  }
  // A normal chat, and the chat a piece of work started from, have nothing but their chat.
  if (chatId !== null) return <ChatOf {...props} chatId={chatId} who={who} />;
  return (
    <div className={bodyLook}>
      <ProjectContext value={props.projectId}>
        <StepPlan step={step} workflow={props.workflow} values={props.values} />
      </ProjectContext>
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
  /** What it opens on, when that is not the chat. */
  readonly opens?: WorkPlace["tab"];
  /** A normal chat that is shown as a drawing. */
  readonly plainChat?: PlainChat | null;
  /** Whether the drawing beside it shows both paths. */
  readonly isBoth?: boolean;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onClose: () => void;
}

type ContentProps = PanelProps & {
  readonly of: StepOfRun | null;
  readonly chatId: string | null;
  readonly problems: readonly ChatProblem[];
  readonly whole: boolean;
};

// The row under the head: the parts of an agent's step, and what can be done with it.
function Row({
  of,
  copy,
  looking,
  onLook,
  onPlace,
}: Pick<BodyProps, "looking" | "onLook"> & {
  readonly of: StepOfRun;
  /** Stands here in a step without parts. With them, each part has its own place for it. */
  readonly copy: ReactNode;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const { work, run, view, step } = of;
  const byAgent = step?.kind === "agent" || step?.kind === "review";
  const tabs =
    byAgent && isStarted(view) ? (
      <StepTabs runId={run.runId} {...{ view, looking, onLook }} />
    ) : null;
  const working = view.state === "working" || view.state === "needsYou";
  const alone = tabs === null && view.chatId === null ? copy : null;
  const buttons =
    alone || working ? (
      <>
        {alone}
        <Stop {...of} />
      </>
    ) : null;
  return <SecondPath {...{ work, run, onPlace, buttons }} stepId={view.stepId} parts={tabs} />;
}

// Everything under the panel's head, which is as new as what went wrong in the chat.
function Content({ of, chatId, problems, whole, ...panel }: ContentProps) {
  const { work, run, stepId, plainChat = null, onPlace } = panel;
  const [looking, onLook] = useState(panel.opens === "changes" ? theChanges : theWholeChat);
  const workflow = shownWorkflow(work, run);
  const step = workflow?.steps.find((one) => one.id === stepId);
  const view = of?.view;
  const plain = plainChat !== null;
  const folderRemoved = run && view ? isFolderRemoved(work.runs, run, view) : false;
  const copy = of && !plain ? <Report {...of} problems={problems} whole={whole} /> : null;
  const toFailure = () => onLook(atTheFailure);
  const byAgent = of !== null && of.who !== null;
  const failure = byAgent ? <Failure view={of.view} problems={problems} onGo={toFailure} /> : null;
  const given: BodyProps["given"] = (details, isLatest) =>
    run && view && step ? (
      <Given {...{ work, run, view, step, details, isLatest, onPlace }} />
    ) : null;
  const body = { run, view, chatId, plain, folderRemoved, looking, onLook, given, copy, failure };
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto">
      {of ? <Asks {...of} onPlace={onPlace} /> : null}
      {run && byAgent ? <Permissions run={run} stepId={stepId} /> : null}
      {of && !plain ? <Row {...{ of, looking, onLook, onPlace }} copy={copy} /> : null}
      {workflow && step ? (
        <Body
          {...body}
          {...{ step, workflow }}
          who={agentOf(step, plainChat)}
          projectId={work.projectId}
          values={work.values}
        />
      ) : null}
    </div>
  );
}

/**
 * What a click on a card opens: its state and result, the questions it has for the person, and
 * then its chat, changes and brief. Before the step has started it shows the plan.
 */
export function StepPanel(props: PanelProps) {
  const { work, run, stepId, plainChat = null, isBoth = false, onClose } = props;
  const { ChatProblems, openChat } = useHost();
  const workflow = shownWorkflow(work, run);
  const step = workflow?.steps.find((one) => one.id === stepId);
  const view = run?.steps.find((one) => one.stepId === stepId);
  const from = work.startedFromChat;
  const chatId = view?.chatId ?? (from?.stepId === stepId ? from.chatId : null);
  const who = agentOf(step, plainChat);
  const place = workflow && plainChat === null ? stepPlace(workflow, stepId) : null;
  const of = run && view ? { work, run, view, step, who, isBoth } : null;
  const agent = plainChat?.agent ?? (step && "agent" in step ? step.agent : null);
  const full =
    chatId === null ? null : (
      <Button size="small" onClick={() => openChat(chatId)}>
        Open full chat
      </Button>
    );
  return (
    <SidePanel
      mark={step ? <StepMark agent={agent} kind={step.kind} /> : null}
      title={stepName(workflow, stepId)}
      about={
        <>
          <PathWord work={work} run={run} stepId={stepId} />
          {of ? (
            <StepAbout {...of} place={place} />
          ) : chatId !== null ? (
            <p>Done in your chat</p>
          ) : step ? (
            <NotStarted {...{ step, place }} />
          ) : null}
        </>
      }
      actions={full}
      onClose={onClose}
    >
      <ChatProblems chatId={chatId}>
        {(problems, whole) => <Content {...props} {...{ of, chatId, problems, whole }} />}
      </ChatProblems>
    </SidePanel>
  );
}
