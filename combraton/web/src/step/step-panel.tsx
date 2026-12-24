import type { Step, Workflow } from "@combraton/drawing";
import type { RunView, StepView, WorkView } from "@combraton/drawing/views";
import { SquareIcon } from "lucide-react";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost, type WorkPlace } from "../host.ts";
import { RequestButtons } from "../needs-you/request.tsx";
import { answering } from "../needs-you/answer-key.ts";
import { Button } from "../parts/button.tsx";
import { Choice } from "../parts/choice.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";
import { shownWorkflow, stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { Changes, CommandResult, Given, useStepDetails, Waiting } from "./details.tsx";
import { Facts } from "./facts.tsx";
import { StepPlan } from "./step-plan.tsx";

type Tab = "chat" | "changes" | "given";

const tabs = [
  { value: "chat", label: "Chat" },
  { value: "changes", label: "Changes" },
  { value: "given", label: "Given" },
] as const;

// The part below keeps a height at which it can be used, however much stands above it.
const bodyLook = "flex min-h-48 flex-1 flex-col gap-3 overflow-auto p-3";

// An agent's step: its own chat, what it changed and what it was given.
function AgentBody({ run, view }: { readonly run: RunView; readonly view: StepView }) {
  const { StepChat } = useHost();
  const [chosen, setChosen] = useState<Tab>("chat");
  const tab = view.chatId === null && chosen === "chat" ? "given" : chosen;
  // Asked again when the changes are opened: a working agent has changed more since.
  const news = `${view.round} ${view.state} ${tab === "changes"}`;
  const answered = useStepDetails(run.runId, view.stepId, news);
  const options = view.chatId === null ? tabs.slice(1) : tabs;
  const details = answered.value;
  return (
    <>
      <div className="flex px-3 pb-2">
        <Choice
          label="What to see of this step"
          options={options}
          value={tab}
          onChange={setChosen}
        />
      </div>
      {tab === "chat" && view.chatId !== null ? (
        <div className="flex min-h-48 flex-1 flex-col border-t">
          <StepChat key={view.chatId} chatId={view.chatId} />
        </div>
      ) : (
        <div className={`${bodyLook} border-t`}>
          {details === null ? (
            <Waiting answered={answered} />
          ) : tab === "changes" ? (
            <Changes files={details.changedFiles} />
          ) : (
            <Given details={details} />
          )}
        </div>
      )}
    </>
  );
}

function CheckBody({ run, view }: { readonly run: RunView; readonly view: StepView }) {
  const answered = useStepDetails(run.runId, view.stepId, `${view.round} ${view.state}`);
  return (
    <div className={`${bodyLook} border-t`}>
      {answered.value === null ? (
        <Waiting answered={answered} />
      ) : (
        <CommandResult command={answered.value.command} />
      )}
    </div>
  );
}

function StopStep({ runId, stepId }: { readonly runId: string; readonly stepId: string }) {
  const { stopStep } = useCalls();
  const sending = useSend();
  return (
    <>
      <Button
        size="small"
        disabled={sending.off}
        onClick={() => void sending.send(() => stopStep({ runId, stepId }))}
      >
        <SquareIcon aria-hidden />
        Stop
      </Button>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </>
  );
}

// The state of the step and what the person can do about it now: answer it, or stop it.
function Status({
  run,
  view,
  step,
  onPlace,
}: {
  readonly run: RunView;
  readonly view: StepView;
  readonly step: Step | undefined;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const { runId } = run;
  const { stepId } = view;
  const requests = run.requests.filter((request) => request.stepId === stepId);
  const atWork = view.state === "working" || view.state === "needsYou";
  return (
    // A long command makes it scroll: what is allowed here can be read to its end first.
    <div
      tabIndex={-1}
      {...answering("card")}
      className="flex min-h-0 flex-col gap-3 overflow-auto px-3 py-2 outline-none"
    >
      <Facts view={view} step={step} />
      {atWork ? (
        <div className="flex flex-wrap items-center gap-2">
          <StopStep key={`${runId} ${stepId} ${view.startedAt}`} runId={runId} stepId={stepId} />
        </div>
      ) : null}
      {requests.map((request) => (
        <RequestButtons
          key={request.requestId}
          runId={runId}
          request={request}
          titled
          onOpenChat={(id) => onPlace({ runId, stepId: id })}
        />
      ))}
    </div>
  );
}

// Before a step has started there is only what the drawing says about it.
function Body({
  run,
  view,
  step,
  workflow,
  values,
}: {
  readonly run: RunView | null;
  readonly view: StepView | undefined;
  readonly step: Step;
  readonly workflow: Workflow;
  readonly values: WorkView["values"];
}) {
  if (run && view && view.state !== "waiting") {
    if (step.kind === "agent" || step.kind === "review") {
      return <AgentBody key={step.id} run={run} view={view} />;
    }
    if (step.kind === "check") return <CheckBody key={step.id} run={run} view={view} />;
  }
  return (
    <div className={`${bodyLook} border-t`}>
      <StepPlan step={step} workflow={workflow} values={values} />
    </div>
  );
}

/**
 * What a click on a card opens: its state and result, the questions it has for the person, and
 * then its chat, changes and brief. Before the step has started it shows the plan.
 */
export function StepPanel({
  work,
  run,
  stepId,
  onPlace,
  onClose,
}: {
  readonly work: WorkView;
  /** `null` while the drawing has not run. */
  readonly run: RunView | null;
  readonly stepId: string;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onClose: () => void;
}) {
  const workflow = shownWorkflow(work, run);
  const step = workflow?.steps.find((one) => one.id === stepId);
  const view = run?.steps.find((one) => one.stepId === stepId);
  return (
    <SidePanel title={stepName(workflow, stepId)} onClose={onClose}>
      {run && view ? <Status run={run} view={view} step={step} onPlace={onPlace} /> : null}
      {workflow && step ? (
        <Body run={run} view={view} step={step} workflow={workflow} values={work.values} />
      ) : null}
    </SidePanel>
  );
}
