// The one row over the chat of a workflow: back to the drawing, which step this is, and the list to
// choose another one.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { ChevronLeftIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useHost, type WorkPlace } from "../host.ts";
import { breakButtons, Button } from "../parts/button.tsx";
import { useWork } from "../use-work.ts";
import { PathSwitch } from "../work/path-switch.tsx";
import { placeOfChat, stepOptions } from "./log-steps.ts";

const allSteps = "";

/** Where a step is: its chat, or its place in the drawing when it has none. */
export function useOpenStep(run: RunView, onPlace: (place: Partial<WorkPlace>) => void) {
  const { openChat } = useHost();
  return (stepId: string) => {
    const chatId = run.steps.find((step) => step.stepId === stepId)?.chatId;
    if (chatId) openChat(chatId);
    else onPlace({ runId: run.runId, stepId });
  };
}

function StepList({
  work,
  run,
  stepId,
  onAll,
  onStep,
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly stepId: string | null;
  readonly onAll: () => void;
  readonly onStep: (stepId: string) => void;
}) {
  return (
    <select
      aria-label="Which step to look at"
      value={stepId ?? allSteps}
      onChange={({ target }) => (target.value === allSteps ? onAll() : onStep(target.value))}
      className="h-7.5 w-80 max-w-full min-w-32 shrink rounded-(--control-radius) border border-input bg-popover px-2 text-[0.8125rem] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:w-full"
    >
      <option value={allSteps}>All steps</option>
      {stepOptions(work, run).map((option) => (
        <option key={option.stepId} value={option.stepId}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

interface RowProps {
  readonly work: WorkView;
  readonly run: RunView;
  readonly stepId: string | null;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}

// The same step on the other path, when it worked there. Its log says the rest.
function Paths({ work, run, stepId, onPlace }: RowProps) {
  const { openChat } = useHost();
  if (work.runs.length < 2) return null;
  const go = (place: Partial<WorkPlace>) => {
    const other = work.runs.find(({ runId }) => runId === place.runId);
    const same = other?.steps.find((one) => one.stepId === stepId && !one.reused);
    if (same?.chatId) openChat(same.chatId);
    else onPlace(place);
  };
  const label = "Which path these steps are of";
  return <PathSwitch {...{ label, run }} runs={work.runs} page="steps" onPlace={go} />;
}

/** The row over the chat of `stepId`, or over the log of all steps when that is `null`. */
export function StepRow({
  children,
  ...props
}: RowProps & {
  /** What else can be chosen here, at the right. */
  readonly children?: ReactNode;
}) {
  const { work, run, stepId, onPlace } = props;
  const openStep = useOpenStep(run, onPlace);
  const { runId } = run;
  const count = run.workflow.steps.length;
  const at = run.workflow.steps.findIndex(({ id }) => id === stepId) + 1;
  return (
    <div
      role="group"
      aria-label="The steps of this work"
      className={`flex min-h-11.5 shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b bg-card px-3.5 py-1.75 ${breakButtons}`}
    >
      <Button size="small" onClick={() => onPlace({ runId, stepId })}>
        <ChevronLeftIcon aria-hidden />
        Back to the drawing
      </Button>
      <span className="text-[0.8125rem] whitespace-nowrap text-muted-foreground">
        {at > 0 ? `Step ${at} of ${count}` : count === 1 ? "1 step" : `${count} steps`}
      </span>
      <StepList
        {...{ work, run, stepId }}
        onAll={() => onPlace({ page: "steps", runId })}
        onStep={openStep}
      />
      <Paths {...props} />
      <span className="flex-1" />
      {children}
      {run.endedAt === null ? null : (
        <Button size="small" onClick={() => onPlace({ page: "receipt", runId })}>
          See the receipt
        </Button>
      )}
    </div>
  );
}

/** The row over the page of one chat. Nothing until the work is there that the chat belongs to. */
export function StepRowOfChat({
  workId,
  chatId,
}: {
  readonly workId: string;
  readonly chatId: string;
}) {
  const { openWork } = useHost();
  const work = useWork(workId).state;
  const place = work && placeOfChat(work, chatId);
  if (!place) return null;
  return (
    <StepRow
      work={work}
      run={place.run}
      stepId={place.stepId}
      onPlace={(next) => openWork(workId, next)}
    />
  );
}
