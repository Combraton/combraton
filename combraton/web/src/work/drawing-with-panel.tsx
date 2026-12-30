// The drawing of a piece of work, and beside it or over it the level of the panel that is open.
import { type ReactNode, useRef } from "react";

import { DraftFoot } from "../bars/draft-run.tsx";
import { DrawingLine } from "../bars/drawing-line.tsx";
import { RunFoot } from "../bars/run-foot.tsx";
import { Drawing } from "../drawing/drawing.tsx";
import { LargePlacesAround } from "../drawing/large-places.tsx";
import { useArrival } from "../drawing/use-arrival.ts";
import type { PathsOnScreen } from "../drawing/use-shown-paths.ts";
import { EditBar } from "../edit/edit-bar.tsx";
import { LeftUnsaved } from "../edit/left-unsaved.tsx";
import { StepEditor } from "../edit/step-editor.tsx";
import { type Sheet, SheetContext } from "../frame/step-sheet.tsx";
import type { Frame } from "../frame/use-frame.ts";
import { WorkflowPanel } from "../frame/workflow-panel.tsx";
import { useHost } from "../host.ts";
import { KeysRestContext } from "../keys/page-keys.tsx";
import { StepsPage } from "../log/steps-page.tsx";
import {
  ProposedDrawingStage,
  ProposedLine,
  useShownProposal,
} from "../mending/proposed-drawing.tsx";
import { NeedsYou } from "../needs-you/needs-you.tsx";
import { ProblemNote } from "../parts/index.ts";
import { MakeSchedule } from "../schedule/make-schedule.tsx";
import { SetupQuestion } from "../setup/setup-question.tsx";
import { StepPanel } from "../step/step-panel.tsx";
import { keepsWords } from "./keeps-words.ts";
import { shownRun } from "./reading.ts";
import { useKeyboardBack, useKeyboardOver } from "./use-keyboard-back.ts";
import { RunPressedContext, type StartRun, useStartRun } from "./use-start-run.ts";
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
  const isOver = frame.isNarrow && frame.level !== null;
  const draft = plainChat === null && work.runs.length === 0;
  // The panel makes room, so that the person sees the whole drawing begin.
  const start = useStartRun(work, () => {
    if (isOver) frame.toDrawing();
    else if (place.stepId !== null) onPlace({ runId });
  });
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Both {...{ ...props, start, draft, isOver }} />
      {isOver && plainChat === null ? <RunFoot {...{ work, place, onPlace }} /> : null}
      {/* Two buttons that say yes to commands do not stand together. */}
      {isOver && draft && work.state === "draft" && frame.level !== "schedule" ? (
        <DraftFoot work={work} starting={start.starting} onRun={() => void start.run()} />
      ) : null}
    </div>
  );
}

interface BothProps extends Props {
  readonly start: StartRun;
  /** Nothing has run yet. */
  readonly draft: boolean;
  /** The panel lies over the drawing. */
  readonly isOver: boolean;
}

// With very large letters the line over the drawing can be higher than its room. Under a panel it must
// not reach over the line at the bottom.
const mainLook = "flex min-h-0 min-w-0 flex-1 flex-col inert:overflow-hidden";

// The panel to which the keyboard goes. What opened the page of the schedule is gone, so that one takes
// it also beside the drawing.
const takesKeyboard = ({ level, stepId }: Frame, isOver: boolean): string | null =>
  isOver || level === "schedule" ? (stepId ?? level) : null;

function Both(props: BothProps) {
  const { work, paths, frame, note, start, isOver } = props;
  const { level, stepId } = frame;
  const box = useRef<HTMLDivElement>(null);
  // A step leaves the keyboard to the drawing, and so does the whole panel when its room goes.
  useKeyboardBack(level === "needsYou" ? level : stepId);
  useKeyboardBack(level === null ? null : "panel");
  useKeyboardOver(box, takesKeyboard(frame, isOver));
  useArrival(work.runs, paths.width > 0);
  return (
    <div ref={box} className="@container/work relative flex min-h-0 flex-1">
      <RunPressedContext value={start}>
        <main inert={isOver} className={mainLook}>
          <KeysRestContext value={isOver}>
            {note}
            <LargePlacesAround>
              <Main {...props} />
            </LargePlacesAround>
          </KeysRestContext>
        </main>
        {isOver ? <Veil onPress={frame.close} /> : null}
        {level === null ? null : <Panel {...props} level={level} />}
      </RunPressedContext>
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

// The drawing with the line over it, or what stands in its place: the log, or a change that an agent
// proposed and that nobody applied.
function Main(props: BothProps) {
  const { work, place, plainChat, paths, frame, start, draft, onPlace } = props;
  const { level } = frame;
  const proposed = useShownProposal();
  const isDrawn = plainChat === null && place.page !== "steps";
  if (isDrawn && proposed !== null) {
    return (
      <>
        <ProposedLine {...{ ...proposed, work }} />
        <ProposedDrawingStage {...{ ...proposed, work, place, paths, level, onPlace }} />
      </>
    );
  }
  return (
    <>
      {isDrawn ? <DrawingLine {...props} /> : null}
      <Shown
        {...props}
        starting={start.starting}
        onRun={() => void start.run()}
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
    </>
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
  if (level === "schedule") {
    const onDrawing = frame.isNarrow ? frame.toDrawing : null;
    return (
      <MakeSchedule
        key={work.workId}
        {...{ work, onDrawing }}
        backTo={frame.tab === "schedule" ? "Back to the schedule" : "Back to Plan"}
        onBack={onClose}
        onDone={() => frame.toWorkflow("schedule")}
      />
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
function Shown(props: Omit<Parameters<typeof Drawing>[0], "level"> & Pick<Props, "frame">) {
  const { work, place, onPlace, above, frame } = props;
  const run = shownRun(work, place.runId);
  if (place.page !== "steps" || run === null) return <Drawing {...props} level={frame.level} />;
  return <StepsPage key={run.runId} {...{ work, run, onPlace, above }} openStepId={place.stepId} />;
}
