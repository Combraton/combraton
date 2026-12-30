// "Run it again": the drawing as the new run will begin, and the question beside it or over it.
import type { RunAgain, RunView, WorkView } from "@combraton/drawing/views";
import { useRef, useState } from "react";

import { SheetContext } from "../frame/step-sheet.tsx";
import type { Frame } from "../frame/use-frame.ts";
import type { WorkPlace } from "../host.ts";
import { KeysRestContext } from "../keys/page-keys.tsx";
import { Button } from "../parts/button.tsx";
import { SetupQuestion } from "../setup/setup-question.tsx";
import { StepPanel } from "../step/step-panel.tsx";
import { useKeyboardOver } from "../work/use-keyboard-back.ts";
import { Veil } from "../work/veil.tsx";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { DrawingToBegin } from "./drawing-to-begin.tsx";
import { RunAgainPanel, runAgainTitle } from "./run-again-panel.tsx";
import { type RunAgainQuestion, useRunAgain } from "./use-run-again.ts";

interface PageProps extends Pick<WorkScreenProps, "work" | "place" | "onPlace"> {
  /** The run that the person came from. It is over. */
  readonly run: RunView;
  readonly frame: Frame;
}

// What stands over the drawing. While another run works it does not say that nothing has started.
function Line({
  question: { told, isStarting, other },
  onQuestion,
}: {
  readonly question: RunAgainQuestion;
  /** Leads back to the question, where that is out of sight. */
  readonly onQuestion: (() => void) | null;
}) {
  const which = told === null ? "the new run" : `run ${told.number}`;
  const [title, text] = other
    ? ["Another run has begun.", "This one was not started."]
    : [`This is how ${which} will begin.`, isStarting ? "Starting…" : "Nothing has started yet."];
  return (
    <>
      <p className="min-w-0 flex-[1_1_12rem]">
        <strong className="me-2 font-semibold text-foreground">{title}</strong>
        <span className="inline-block">{text}</span>
      </p>
      {onQuestion ? (
        <Button size="small" onClick={onQuestion}>
          Back to the question
        </Button>
      ) : null}
    </>
  );
}

// What a step of the drawing will be told. It has not run, so nothing of an older run stands there.
function StepToCome({ work, place, onPlace, frame }: Omit<PageProps, "run">) {
  const { runId, stepId } = place;
  const onBack = () => frame.leave?.();
  if (stepId === null) return null;
  return (
    <SheetContext value={{ label: `Back to “${runAgainTitle}”`, onBack, onDrawing: null }}>
      <StepPanel
        key={stepId}
        work={{ ...work, runs: [] }}
        run={null}
        plainChat={null}
        stepId={stepId}
        onPlace={(next) => onPlace({ page: "again", runId, ...next })}
        onClose={onBack}
        isBoth={false}
      />
    </SheetContext>
  );
}

// The run that the server calls the last one. The person can have come from an older one.
function lastRunOf({ runs }: WorkView, from: RunView, told: RunAgain | null): RunView {
  const paths = told?.last.paths.map(({ runId }) => runId) ?? [];
  if (paths.includes(from.runId)) return from;
  return runs.findLast(({ runId }) => paths.includes(runId)) ?? runs.at(-1) ?? from;
}

/** The page of the question. It starts nothing by itself, and Escape leads back to the result. */
export function RunAgainPage({ work, run, place, onPlace, frame }: PageProps) {
  const box = useRef<HTMLDivElement>(null);
  const { runId, stepId } = place;
  const toNewest = () => onPlace({ runId: null });
  const question = useRunAgain(work, toNewest);
  const { told, start, other } = question;
  // On a narrow page only one of the two is in sight.
  const [isDrawing, setDrawing] = useState(false);
  const isPanel = !frame.isNarrow || !isDrawing || stepId !== null;
  const isOver = frame.isNarrow && isPanel;
  useKeyboardOver(box, isPanel ? (stepId ?? "again") : null);
  const showDrawing = () => setDrawing(true);
  const number = told === null ? "The new run" : `Run ${told.number}`;
  return (
    <div ref={box} className="@container/work relative flex min-h-0 flex-1">
      <main inert={isOver} className="flex min-h-0 min-w-0 flex-1 flex-col inert:overflow-hidden">
        <KeysRestContext value={isOver}>
          <DrawingToBegin
            work={work}
            openId={stepId}
            onOpen={(next) => onPlace({ page: "again", runId, stepId: next })}
            line={
              <Line question={question} onQuestion={isPanel ? null : () => setDrawing(false)} />
            }
            title={other ? "Another run has begun" : `${number}, not started`}
          />
        </KeysRestContext>
      </main>
      {isOver ? <Veil onPress={stepId === null ? showDrawing : frame.leave} /> : null}
      {stepId !== null ? (
        <StepToCome {...{ work, place, onPlace, frame }} />
      ) : isPanel ? (
        <RunAgainPanel
          {...{ work, question }}
          run={lastRunOf(work, run, told)}
          onBack={frame.toResult}
          onDrawing={frame.isNarrow ? showDrawing : null}
          onOther={toNewest}
        />
      ) : null}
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

/** Whether this place asks to run the work again. Only a run that is on the page can be run again. */
export const isAgainPage = ({ page }: WorkPlace, run: RunView | null): run is RunView =>
  page === "again" && run !== null;
