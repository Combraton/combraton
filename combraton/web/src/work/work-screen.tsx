import { type ComponentProps, type ReactNode, useRef } from "react";

import { CommandsInSight } from "../bars/commands-to-read.tsx";
import { ComparePage } from "../compare/compare-page.tsx";
import { Drawing } from "../drawing/drawing.tsx";
import { useArrival } from "../drawing/use-arrival.ts";
import { type PathsOnScreen, useShownPaths } from "../drawing/use-shown-paths.ts";
import { EditBar } from "../edit/edit-bar.tsx";
import { StepEditor } from "../edit/step-editor.tsx";
import { LeftUnsaved } from "../edit/left-unsaved.tsx";
import { NeedsYou } from "../needs-you/needs-you.tsx";
import { Button, ProblemNote } from "../parts/index.ts";
import { ReceiptPage } from "../receipt/receipt-page.tsx";
import { SetupQuestion } from "../setup/setup-question.tsx";
import { DrawnProjectContext, useHost } from "../host.ts";
import { PageKeys } from "../keys/page-keys.tsx";
import { NothingYet } from "../log/nothing-yet.tsx";
import { StepsPage } from "../log/steps-page.tsx";
import { useCloseChanges } from "../step/kept-changes.ts";
import { StepPanel } from "../step/step-panel.tsx";
import { ArchivedNote } from "./archived-note.tsx";
import { isOnlyPlan, shownRun } from "./reading.ts";
import { useEscape } from "./use-escape.ts";
import { useKeyboardBack } from "./use-keyboard-back.ts";
import { useStartRun } from "./use-start-run.ts";
import { waysBack } from "./ways-back.ts";
import { WorkHeader } from "./work-header.tsx";
import type { WorkScreenProps } from "./work-screen-props.ts";

/** The page of a piece of work: its header, and the drawing, the comparison or the receipt. */
export function WorkScreen(
  given: WorkScreenProps & {
    /** Watches the work again. Left out where nothing is watched. */
    readonly onRetry?: () => void;
    /** Stands under the top line, which so is at the same place as above a chat. */
    readonly note?: ReactNode;
  },
) {
  const { work, plainChat, problem, onRetry, note } = given;
  const paths = useShownPaths(given);
  useCloseChanges(work);
  const { place } = paths;
  const props = { ...given, place, paths };
  const run = shownRun(work, place.runId);
  const box = useRef<HTMLDivElement>(null);
  const { close, leave } = waysBack(props);
  useEscape(box, close, leave);
  return (
    <PageKeys>
      <div ref={box} className="flex min-h-0 flex-1 flex-col bg-background text-foreground">
        <WorkHeader {...props} />
        {note}
        <ArchivedNote workId={work.workId} />
        <Wrong {...{ problem, onRetry }} />
        {place.page === "compare" ? (
          <ComparePage {...props} />
        ) : place.page === "receipt" && run !== null ? (
          <ReceiptPage {...props} run={run} />
        ) : (
          <CommandsInSight
            key={work.workId}
            work={work}
            isDraft={props.plainChat === null && work.runs.length === 0}
          >
            <DrawnProjectContext value={plainChat?.inProject === false ? null : work.projectId}>
              <DrawingWithPanel {...props} onClose={close} />
            </DrawnProjectContext>
          </CommandsInSight>
        )}
      </div>
    </PageKeys>
  );
}

// What went wrong with the page as a whole.
function Wrong({
  problem,
  onRetry,
}: Pick<WorkScreenProps, "problem"> & { readonly onRetry: (() => void) | undefined }) {
  if (problem === null) return null;
  return (
    <div className="p-3">
      <ProblemNote problem={problem}>
        {onRetry ? (
          <Button size="small" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </ProblemNote>
    </div>
  );
}

function DrawingWithPanel(
  props: WorkScreenProps & {
    readonly paths: PathsOnScreen;
    /** Closes the panel, and is `null` while none is open. */
    readonly onClose: (() => void) | null;
  },
) {
  const { work, place, plainChat, paths, onClose } = props;
  const start = useStartRun(work);
  const draft = plainChat === null && work.runs.length === 0;
  useKeyboardBack(place.page === "needsYou" ? place.page : place.stepId);
  useArrival(work.runs, paths.width > 0);
  // The panel makes room, so that the person sees the whole drawing begin.
  const begin = () => {
    if (place.stepId !== null) onClose?.();
    void start.run();
  };
  return (
    <div className="@container/work relative flex min-h-0 flex-1">
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Shown
          {...props}
          starting={start.starting}
          onRun={begin}
          above={<Above {...props} draft={draft} problem={start.problem} onProblem={start.tell} />}
        />
      </main>
      {onClose === null ? null : (
        <Panel {...props} draft={draft} isBoth={paths.isBoth} onClose={onClose} />
      )}
      {start.setupNeeded ? (
        <SetupQuestion
          projectId={work.projectId}
          onDone={() => void start.run()}
          onClose={start.giveUp}
        />
      ) : null}
    </div>
  );
}

// What stands beside the drawing: the list of what waits, or a step.
interface PanelProps extends WorkScreenProps {
  readonly draft: boolean;
  readonly isBoth: boolean;
  readonly onClose: () => void;
}

function Panel(props: PanelProps) {
  const { work, place, plainChat, draft, isBoth, onPlace, onClose } = props;
  const { stepId } = place;
  const { PanelRoom } = useHost();
  if (place.page === "needsYou") {
    return (
      <>
        <PanelRoom isNarrow />
        <NeedsYou {...{ work, onPlace, onClose }} runId={place.runId} />
      </>
    );
  }
  if (stepId === null) return null;
  if (draft && stepId !== work.startedFromChat?.stepId) {
    return <StepEditor {...{ work, stepId, onPlace, onClose }} />;
  }
  const run = shownRun(work, place.runId);
  return (
    <StepPanel
      // Another step opens on its own chat, not on what was looked at in the last one. So does
      // the same step of the other path.
      key={`${run?.runId} ${stepId}`}
      {...{ work, run, plainChat, stepId, isBoth, onPlace, onClose }}
      opens={place.tab}
    />
  );
}

// What the person must know about the drawing before anything else, or can change in it.
function Above({
  work,
  place,
  onPlace,
  draft,
  problem,
  onProblem,
}: ComponentProps<typeof EditBar> &
  Pick<WorkScreenProps, "problem"> & { readonly draft: boolean }) {
  return (
    <>
      {problem === null ? null : <ProblemNote problem={problem} />}
      {draft ? <EditBar {...{ work, place, onPlace, onProblem }} /> : <LeftUnsaved work={work} />}
    </>
  );
}

// The drawing, or what all its steps did. Of a draft that is nothing yet.
function Shown(props: ComponentProps<typeof Drawing>) {
  const { work, place, onPlace, above } = props;
  const run = shownRun(work, place.runId);
  if (place.page === "steps" && isOnlyPlan(work, place)) {
    return <NothingYet goal={work.goal} onDrawing={() => onPlace({})} />;
  }
  if (place.page !== "steps" || run === null) return <Drawing {...props} />;
  return <StepsPage key={run.runId} {...{ work, run, onPlace, above }} openStepId={place.stepId} />;
}
