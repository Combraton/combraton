// The drawing as a new run will begin with it. Nothing on it can be changed or moved.
import type { Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { type ReactNode, useRef } from "react";

import { Bar, barLine, barTitle } from "../bars/bar.tsx";
import { countsOf } from "../bars/run-words.ts";
import { Canvas } from "../drawing/canvas.tsx";
import { cardsOf } from "../drawing/cards.ts";
import { LargePlacesAround, ZoomPlace } from "../drawing/large-places.tsx";
import { type Covered, Stage } from "../drawing/stage.tsx";
import type { CanvasHand } from "../drawing/tools.tsx";
import { useCanvasEdits } from "../edit/use-canvas-edits.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { useUsedBy } from "../parts/model-name.ts";
import { shownWorkflow } from "../work/reading.ts";
import { chatStepOf } from "./start-words.ts";

interface ToBegin {
  readonly work: WorkView;
  readonly openId: string | null;
  readonly onOpen: (stepId: string) => void;
}

const nothing = () => undefined;

function Cards({
  work,
  workflow,
  covered,
  ...open
}: ToBegin & { readonly workflow: Workflow; readonly covered: Covered }) {
  const { workId, projectId, problems, startedFromChat, values } = work;
  const hand = useRef<CanvasHand>(null);
  const { store } = useDrawingEdits(work);
  const usedBy = useUsedBy(projectId);
  const still = { workId, drawing: null, store, openId: null, onOpen: nothing, onMessage: nothing };
  const edits = useCanvasEdits(still);
  const about = { values, problems, startedFromChat, usedBy, plainChat: null };
  const cards = cardsOf({ workflow, run: null, ...about });
  return (
    <Canvas
      {...{ workId, workflow, cards, covered, edits, hand, ...open }}
      run={null}
      answers={() => null}
      onMax={null}
      canChange={false}
      canAdd={false}
    />
  );
}

/** `line` stands over the drawing, and `title` in its bar over what the drawing holds. */
export function DrawingToBegin({
  line,
  title,
  ...drawn
}: ToBegin & { readonly line: ReactNode; readonly title: string }) {
  const workflow = shownWorkflow(drawn.work, null);
  if (workflow === null) return null;
  const words = (
    <>
      <p className={barTitle}>{title}</p>
      <p className={barLine}>{countsOf(workflow, chatStepOf(drawn.work))}</p>
    </>
  );
  return (
    <LargePlacesAround>
      <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-3.5 gap-y-1 border-b bg-background py-1 ps-4.5 pe-3.5 text-[0.8125rem] text-muted-foreground">
        {line}
        <ZoomPlace />
      </div>
      <Stage top={null} bottom={<Bar words={words} />}>
        {(covered) => <Cards {...{ ...drawn, workflow, covered }} />}
      </Stage>
    </LargePlacesAround>
  );
}
