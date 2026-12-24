import { ComparePage } from "../compare/compare-page.tsx";
import { Drawing } from "../drawing/drawing.tsx";
import { EditBar } from "../edit/edit-bar.tsx";
import { StepEditor } from "../edit/step-editor.tsx";
import { TroubleNote } from "../errors/trouble-note.tsx";
import { NeedsYou } from "../needs-you/needs-you.tsx";
import { ProblemNote } from "../parts/index.ts";
import { ReceiptPage } from "../receipt/receipt-page.tsx";
import { SetupQuestion } from "../setup/setup-question.tsx";
import { StepPanel } from "../step/step-panel.tsx";
import { plainDrawing, shownRun } from "./reading.ts";
import { useStartRun } from "./use-start-run.ts";
import { WorkHeader } from "./work-header.tsx";
import type { WorkScreenProps } from "./work-screen-props.ts";

/** The page of a piece of work: its header, and the drawing, the comparison or the receipt. */
export function WorkScreen(props: WorkScreenProps) {
  const { work, place, problem } = props;
  const run = shownRun(work, place.runId);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background text-foreground">
      <WorkHeader {...props} />
      {problem === null ? null : (
        <div className="p-3">
          <ProblemNote problem={problem} />
        </div>
      )}
      {place.page === "compare" ? (
        <ComparePage {...props} />
      ) : place.page === "receipt" && run !== null ? (
        <ReceiptPage {...props} run={run} />
      ) : (
        <DrawingWithPanel {...props} />
      )}
    </div>
  );
}

function DrawingWithPanel(props: WorkScreenProps) {
  const { work, place, plainChat, onPlace } = props;
  const start = useStartRun(work.workId);
  const run = shownRun(work, place.runId);
  const draft = plainChat === null && work.runs.length === 0;
  const close = () => onPlace({ ...plainDrawing, runId: place.runId });
  return (
    <div className="relative flex min-h-0 flex-1">
      <main className="flex min-w-0 flex-1 flex-col overflow-auto">
        {start.problem === null ? null : <ProblemNote problem={start.problem} />}
        {draft ? <EditBar work={work} place={place} onPlace={onPlace} /> : null}
        {run?.pause ? <TroubleNote run={run} pause={run.pause} /> : null}
        <Drawing {...props} starting={start.starting} onRun={() => void start.run()} />
      </main>
      {place.page === "needsYou" ? (
        <NeedsYou work={work} onPlace={onPlace} onClose={close} />
      ) : place.stepId === null ? null : draft ? (
        <StepEditor work={work} stepId={place.stepId} onPlace={onPlace} onClose={close} />
      ) : (
        <StepPanel work={work} run={run} stepId={place.stepId} onPlace={onPlace} onClose={close} />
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
