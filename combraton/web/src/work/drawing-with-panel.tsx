// The drawing of a piece of work, and beside it or over it the level of the panel that is open.
import type { ReactNode } from "react";

import { DrawingLine } from "../bars/drawing-line.tsx";
import { RunFoot } from "../bars/run-foot.tsx";
import { Drawing } from "../drawing/drawing.tsx";
import { useArrival } from "../drawing/use-arrival.ts";
import type { PathsOnScreen } from "../drawing/use-shown-paths.ts";
import { EditBar } from "../edit/edit-bar.tsx";
import { LeftUnsaved } from "../edit/left-unsaved.tsx";
import { StepEditor } from "../edit/step-editor.tsx";
import { type Sheet, SheetContext } from "../frame/step-sheet.tsx";
import type { Frame } from "../frame/use-frame.ts";
import { WorkflowPanel } from "../frame/workflow-panel.tsx";
import { useHost } from "../host.ts";
import { StepsPage } from "../log/steps-page.tsx";
import { NeedsYou } from "../needs-you/needs-you.tsx";
import { ProblemNote } from "../parts/index.ts";
import { SetupQuestion } from "../setup/setup-question.tsx";
import { StepPanel } from "../step/step-panel.tsx";
import { keepsWords } from "./keeps-words.ts";
import { shownRun } from "./reading.ts";
import { useKeyboardBack } from "./use-keyboard-back.ts";
import { RunPressedContext, useStartRun } from "./use-start-run.ts";
import type { WorkScreenProps } from "./work-screen-props.ts";

interface Props extends WorkScreenProps {
  readonly paths: PathsOnScreen;
  readonly frame: Frame;
  /** Stands over the drawing, and not over the panel. */
  readonly note: ReactNode;
}

/**
 * The page of the drawing, and of the log of all steps, with its panel. Where the panel lies over the
 * drawing, and so over the bar of a run, a line below both says what waits and can stop it.
 */
export function DrawingWithPanel(props: Props) {
  const { work, place, plainChat, frame, onPlace } = props;
  const { runId } = place;
  const run = plainChat === null ? shownRun(work, runId) : null;
  const isCovered = frame.isNarrow && frame.level !== null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Both {...props} />
      {isCovered && run?.endedAt === null ? (
        <RunFoot run={run} onOpen={(stepId) => onPlace({ runId, stepId })} />
      ) : null}
    </div>
  );
}

function Both(props: Props) {
  const { work, place, plainChat, paths, frame, note, onPlace } = props;
  const { level, stepId, isNarrow } = frame;
  const start = useStartRun(work);
  const draft = plainChat === null && work.runs.length === 0;
  useKeyboardBack(level === "needsYou" ? level : stepId);
  useArrival(work.runs, paths.width > 0);
  // The step makes room, so that the person sees the whole drawing begin.
  const begin = () => {
    if (place.stepId !== null) onPlace({ runId: place.runId });
    void start.run();
  };
  const isOver = isNarrow && level !== null;
  return (
    <div className="@container/work relative flex min-h-0 flex-1">
      <main inert={isOver} className="flex min-h-0 min-w-0 flex-1 flex-col">
        {note}
        {plainChat === null && place.page !== "steps" ? <DrawingLine {...props} /> : null}
        <Shown
          {...props}
          starting={start.starting}
          onRun={begin}
          above={
            <>
              {start.problem === null ? null : <ProblemNote problem={start.problem} />}
              {draft ? (
                <EditBar work={work} isStepOpen={level === "step"} />
              ) : (
                <LeftUnsaved work={work} />
              )}
            </>
          }
        />
      </main>
      {isOver ? <Veil onPress={frame.close} /> : null}
      {level === null ? null : (
        <RunPressedContext value={start}>
          <Panel {...props} draft={draft} level={level} />
        </RunPressedContext>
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

// Dims the drawing under a panel that lies over it. A press on it closes that panel, but never one
// with words in it that would be lost. The keyboard has the button in the panel for the same.
function Veil({ onPress }: { readonly onPress: (() => void) | null }) {
  return (
    <div
      data-veil
      aria-hidden
      className="absolute inset-0 z-15 bg-(--veil)"
      onClick={({ currentTarget: { parentElement } }) => {
        if (parentElement !== null && !keepsWords(parentElement)) onPress?.();
      }}
    />
  );
}

function Panel(props: Props & { readonly draft: boolean; readonly level: string }) {
  const { work, place, plainChat, draft, level, frame, paths, onPlace } = props;
  const { stepId } = frame;
  const { PanelRoom } = useHost();
  const onClose = frame.close ?? frame.toDrawing;
  if (level === "needsYou") {
    return (
      <>
        <PanelRoom isNarrow />
        <NeedsYou {...{ work, onPlace, onClose }} runId={place.runId} />
      </>
    );
  }
  if (stepId === null) return <WorkflowPanel {...{ work, place, onPlace, frame }} />;
  const run = shownRun(work, place.runId);
  return (
    <SheetContext value={sheetOf(props)}>
      {draft && stepId !== work.startedFromChat?.stepId ? (
        <StepEditor {...{ work, stepId, onPlace, onClose }} />
      ) : (
        <StepPanel
          // Another step opens on its own chat, not on what was looked at in the last one. So does
          // the same step of the other path.
          key={`${run?.runId} ${stepId}`}
          {...{ work, run, plainChat, stepId, onPlace, onClose }}
          isBoth={paths.isBoth}
          opens={place.tab}
        />
      )}
    </SheetContext>
  );
}

// Where the way back over a step leads. From the log of all steps that is the log.
function sheetOf({ place, frame }: Pick<Props, "place" | "frame">): Sheet {
  const back = frame.close ?? frame.toDrawing;
  if (place.page === "steps") return { label: "Back to all steps", onBack: back, onDrawing: null };
  if (!frame.hasWorkflow) return { label: "Back to the drawing", onBack: back, onDrawing: null };
  return {
    label: "Back to the whole workflow",
    onBack: () => frame.toWorkflow(),
    onDrawing: frame.isAlone ? frame.toDrawing : null,
  };
}

// The drawing, or what all its steps did. Of a draft that is nothing yet.
function Shown(props: Parameters<typeof Drawing>[0] & Pick<Props, "frame">) {
  const { work, place, onPlace, above } = props;
  const run = shownRun(work, place.runId);
  if (place.page !== "steps" || run === null) return <Drawing {...props} />;
  return <StepsPage key={run.runId} {...{ work, run, onPlace, above }} openStepId={place.stepId} />;
}
