import type { ComponentProps, KeyboardEvent } from "react";

import { CommandsInSight } from "../bars/commands-to-read.tsx";
import { ComparePage } from "../compare/compare-page.tsx";
import { Drawing } from "../drawing/drawing.tsx";
import { type PathsOnScreen, useShownPaths } from "../drawing/use-shown-paths.ts";
import { EditBar } from "../edit/edit-bar.tsx";
import { StepEditor } from "../edit/step-editor.tsx";
import { LeftUnsaved } from "../edit/left-unsaved.tsx";
import { NeedsYou } from "../needs-you/needs-you.tsx";
import { Button, ProblemNote } from "../parts/index.ts";
import { ReceiptPage } from "../receipt/receipt-page.tsx";
import { SetupQuestion } from "../setup/setup-question.tsx";
import { AllSteps } from "../step/all-steps.tsx";
import { StepPanel } from "../step/step-panel.tsx";
import { ArchivedNote } from "./archived-note.tsx";
import { PathSwitch } from "./path-switch.tsx";
import { plainDrawing, shownRun } from "./reading.ts";
import { useStartRun } from "./use-start-run.ts";
import { WorkHeader } from "./work-header.tsx";
import type { WorkScreenProps } from "./work-screen-props.ts";

/** The page of a piece of work: its header, and the drawing, the comparison or the receipt. */
export function WorkScreen(
  given: WorkScreenProps & {
    /** Watches the work again. Left out where nothing is watched. */
    readonly onRetry?: () => void;
  },
) {
  const { work, problem, onRetry } = given;
  const paths = useShownPaths(given);
  const { place } = paths;
  const props = { ...given, place, paths };
  const run = shownRun(work, place.runId);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background text-foreground">
      <WorkHeader {...props} />
      <ArchivedNote workId={work.workId} />
      {problem === null ? null : (
        <div className="p-3">
          <ProblemNote problem={problem}>
            {onRetry ? (
              <Button size="small" onClick={onRetry}>
                Try again
              </Button>
            ) : null}
          </ProblemNote>
        </div>
      )}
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
          <DrawingWithPanel {...props} />
        </CommandsInSight>
      )}
    </div>
  );
}

function DrawingWithPanel(props: WorkScreenProps & { readonly paths: PathsOnScreen }) {
  const { work, place, plainChat, onPlace } = props;
  const start = useStartRun(work);
  const run = shownRun(work, place.runId);
  const draft = plainChat === null && work.runs.length === 0;
  // Closing a panel stays on the page it was opened from.
  const stays = place.page === "steps" ? place.page : plainDrawing.page;
  const close = () => onPlace({ page: stays, runId: place.runId });
  const escape = (event: KeyboardEvent) => {
    const open = place.stepId !== null || place.page === "needsYou";
    if (event.key !== "Escape" || event.defaultPrevented || !open) return;
    // In a note or a chat box Escape belongs to the writing, which closing the panel would lose.
    const target = event.target as Element;
    if (target.closest("textarea, input, form, [contenteditable='true']")) return;
    close();
  };
  return (
    <div className="relative flex min-h-0 flex-1" onKeyDown={escape}>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Shown
          {...props}
          starting={start.starting}
          onRun={() => void start.run()}
          above={<Above {...props} draft={draft} problem={start.problem} />}
        />
      </main>
      {place.page === "needsYou" ? (
        <NeedsYou work={work} runId={place.runId} onPlace={onPlace} onClose={close} />
      ) : place.stepId === null ? null : draft && place.stepId !== work.startedFromChat?.stepId ? (
        <StepEditor work={work} stepId={place.stepId} onPlace={onPlace} onClose={close} />
      ) : (
        <StepPanel
          // Another step opens on its own chat, not on what was looked at in the last one. So does
          // the same step of the other path.
          key={`${run?.runId} ${place.stepId}`}
          {...{ work, run, plainChat, onPlace }}
          stepId={place.stepId}
          onClose={close}
        />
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

// What the person must know about the drawing before anything else, or can change in it.
function Above({
  work,
  place,
  onPlace,
  draft,
  problem,
}: Pick<WorkScreenProps, "work" | "place" | "onPlace" | "problem"> & { readonly draft: boolean }) {
  return (
    <>
      {problem === null ? null : <ProblemNote problem={problem} />}
      {draft ? (
        <EditBar work={work} place={place} onPlace={onPlace} />
      ) : (
        <LeftUnsaved work={work} />
      )}
    </>
  );
}

// The drawing, or all its steps on one line of time.
function Shown(props: ComponentProps<typeof Drawing>) {
  const { work, place, onPlace, above } = props;
  const run = shownRun(work, place.runId);
  if (place.page !== "steps" || run === null) return <Drawing {...props} />;
  return (
    <div className="min-h-0 flex-1 overflow-auto scrollbar-gutter-both">
      {above}
      {work.runs.length > 1 ? (
        <div className="mx-auto flex w-full max-w-4xl px-4 pt-3">
          <PathSwitch
            label="Which path these steps are of"
            {...{ runs: work.runs, run, page: "steps", onPlace }}
          />
        </div>
      ) : null}
      <AllSteps
        work={work}
        run={run}
        openStepId={place.stepId}
        onOpen={(stepId) => onPlace({ page: "steps", runId: place.runId, stepId })}
      />
    </div>
  );
}
