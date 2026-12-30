// A drawing that is only looked at: as a new run will begin with it, or as an old run left it. Nothing
// on it can be changed or moved.
import type { Workflow } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";
import { type ReactNode, useRef } from "react";

import { Bar, barLine, barTitle } from "../bars/bar.tsx";
import { Canvas } from "../drawing/canvas.tsx";
import { type CardModel, cardsOf } from "../drawing/cards.ts";
import { LargePlacesAround, ZoomPlace } from "../drawing/large-places.tsx";
import { type Covered, Stage } from "../drawing/stage.tsx";
import type { CanvasHand } from "../drawing/tools.tsx";
import { useCanvasEdits } from "../edit/use-canvas-edits.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { useUsedBy } from "../parts/model-name.ts";
import { shownWorkflow } from "../work/reading.ts";

interface StillProps {
  readonly work: WorkView;
  /** The run that it shows, or `null` for one that has not begun. */
  readonly run: RunView | null;
  readonly openId: string | null;
  readonly onOpen: (stepId: string) => void;
  /** Gives a card other words than its step would have here. */
  readonly change?: ((card: CardModel) => CardModel) | undefined;
}

const nothing = () => undefined;
const asItIs = (card: CardModel) => card;

function Cards({
  work,
  run,
  workflow,
  covered,
  change = asItIs,
  ...open
}: StillProps & { readonly workflow: Workflow; readonly covered: Covered }) {
  const { workId, projectId, problems, startedFromChat, values } = work;
  const hand = useRef<CanvasHand>(null);
  const { store } = useDrawingEdits(work);
  const usedBy = useUsedBy(projectId);
  const still = { workId, drawing: null, store, openId: null, onOpen: nothing, onMessage: nothing };
  const edits = useCanvasEdits(still);
  const about = { values, problems, startedFromChat, usedBy, plainChat: null };
  const cards = cardsOf({ workflow, run, ...about }).map(change);
  return (
    <Canvas
      {...{ workId, workflow, run, cards, covered, edits, hand, ...open }}
      answers={() => null}
      onMax={null}
      canChange={false}
      canAdd={false}
    />
  );
}

/** `line` stands over the drawing, and `bar` under it. */
export function StillDrawing({
  line,
  bar,
  ...drawn
}: StillProps & {
  readonly line: ReactNode;
  readonly bar: { readonly title: string; readonly line: string } | null;
}) {
  const workflow = shownWorkflow(drawn.work, drawn.run);
  if (workflow === null) return null;
  const words = bar && (
    <>
      <p className={barTitle}>{bar.title}</p>
      <p className={barLine}>{bar.line}</p>
    </>
  );
  return (
    <LargePlacesAround>
      <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-3.5 gap-y-1 border-b bg-background py-1 ps-4.5 pe-3.5 text-[0.8125rem] text-muted-foreground">
        {line}
        <ZoomPlace />
      </div>
      <Stage top={null} bottom={words && <Bar words={words} />}>
        {(covered) => <Cards {...{ ...drawn, workflow, covered }} />}
      </Stage>
    </LargePlacesAround>
  );
}
