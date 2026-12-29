// The one row over the chat of a step and over the log: the ways back, which step this is, and the
// list to choose another one.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { ChevronLeftIcon } from "lucide-react";
import { type ReactNode, useCallback } from "react";

import { useCalls } from "../calls.ts";
import { arriveAt } from "../drawing/use-arrival.ts";
import { stepPlace } from "../frame/head-words.ts";
import { useHost, type WorkPlace } from "../host.ts";
import { breakButtons, Button } from "../parts/button.tsx";
import { DrawingIcon } from "../parts/drawing-icon.tsx";
import { useAnswer } from "../use-answer.ts";
import { useWork } from "../use-work.ts";
import { PathSwitch } from "../work/path-switch.tsx";
import { earlierTryOf, placeOfChat, stepOptions } from "./log-steps.ts";

const allSteps = "";
const thisTry = "this try";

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
  isEarlier,
  onAll,
  onStep,
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly stepId: string | null;
  readonly isEarlier: boolean;
  readonly onAll: () => void;
  readonly onStep: (stepId: string) => void;
}) {
  const options = stepOptions(work, run);
  const tried = isEarlier ? options.find((option) => option.stepId === stepId) : undefined;
  return (
    <select
      aria-label="Which step to look at"
      value={tried ? thisTry : (stepId ?? allSteps)}
      onChange={({ target }) => (target.value === allSteps ? onAll() : onStep(target.value))}
      className="h-7.5 w-80 max-w-full min-w-32 shrink rounded-(--control-radius) border border-input bg-popover px-2 text-[0.8125rem] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:w-full"
    >
      <option value={allSteps}>All steps</option>
      {/* The step itself stays in the list too, and leads to its newest try. */}
      {tried ? <option value={thisTry}>{`${tried.name}, earlier try`}</option> : null}
      {options.map((option) => (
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
  /** The chat below is of an earlier try of the step, and not its newest. */
  readonly isEarlier?: boolean;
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

// Over the log there is only the drawing to go back to. Over the chat of one step there is the whole
// workflow too, which it is a part of.
function WaysBack({
  run: { runId },
  stepId,
  onPlace,
}: Pick<RowProps, "run" | "stepId" | "onPlace">) {
  // Without the step open beside it, which would show the same chat again. The card has the keyboard.
  const toDrawing = () => {
    if (stepId !== null) arriveAt({ runId, stepId });
    onPlace({ runId });
  };
  if (stepId === null) {
    return (
      <Button size="small" onClick={toDrawing}>
        <ChevronLeftIcon aria-hidden />
        Back to the drawing
      </Button>
    );
  }
  return (
    <>
      <Button size="small" onClick={() => onPlace({ page: "workflow", runId })}>
        <ChevronLeftIcon aria-hidden />
        Back to the whole workflow
      </Button>
      <Button size="small" onClick={toDrawing}>
        <DrawingIcon />
        Show it in the drawing
      </Button>
    </>
  );
}

/** The row over the chat of `stepId`, or over the log of all steps when that is `null`. */
export function StepRow({
  children,
  ...props
}: RowProps & {
  /** What else can be chosen here, at the right. */
  readonly children?: ReactNode;
}) {
  const { work, run, stepId, isEarlier = false, onPlace } = props;
  const openStep = useOpenStep(run, onPlace);
  const { runId } = run;
  const count = run.workflow.steps.length;
  const place = stepId === null ? null : stepPlace(run.workflow, stepId);
  return (
    <div
      role="group"
      aria-label="The steps of this work"
      className={`flex min-h-11.5 shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b bg-card px-3.5 py-1.75 ${breakButtons}`}
    >
      <WaysBack {...{ run, stepId, onPlace }} />
      <span className="text-[0.8125rem] whitespace-nowrap text-muted-foreground">
        {place !== null
          ? `${place}${isEarlier ? ", earlier try" : ""}`
          : count === 1
            ? "1 step"
            : `${count} steps`}
      </span>
      <StepList
        {...{ work, run, stepId, isEarlier }}
        onAll={() => onPlace({ page: "steps", runId })}
        onStep={openStep}
      />
      <Paths {...props} />
      <span className="flex-1 text-end text-[0.8125rem] text-muted-foreground max-xl:sr-only">
        {stepId === null ? "" : "This is the chat of one step."}
      </span>
      {children}
      {run.endedAt === null ? null : (
        <Button size="small" onClick={() => onPlace({ page: "receipt", runId })}>
          See the receipt
        </Button>
      )}
    </div>
  );
}

// Only the log of a run knows the chats of earlier tries, so each run of the work is asked.
function StepRowOfEarlierTry({
  work,
  chatId,
  onPlace,
}: Pick<RowProps, "work" | "onPlace"> & { readonly chatId: string }) {
  const { runLog } = useCalls();
  const runIds = work.runs.map(({ runId }) => runId).join("\n");
  const ask = useCallback(
    () =>
      Promise.all(
        runIds.split("\n").map(async (runId) => ({ ...(await runLog({ runId })), runId })),
      ),
    [runLog, runIds],
  );
  const { value } = useAnswer(ask);
  const place = value && earlierTryOf(value, chatId);
  const run = work.runs.find(({ runId }) => runId === place?.runId);
  if (!place || !run) return null;
  return <StepRow {...{ work, run, onPlace }} stepId={place.stepId} isEarlier />;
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
  if (!work) return null;
  const onPlace = (next: Partial<WorkPlace>) => openWork(workId, next);
  const place = placeOfChat(work, chatId);
  if (place === null) return <StepRowOfEarlierTry {...{ work, chatId, onPlace }} />;
  return <StepRow {...{ work, onPlace }} run={place.run} stepId={place.stepId} />;
}
