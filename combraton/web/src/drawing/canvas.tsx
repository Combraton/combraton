import type { Loop, Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import { type ReactNode, type RefObject, use, useImperativeHandle, useMemo, useRef } from "react";

import { AddHere } from "../edit/add-here.tsx";
import type { CanvasEdits } from "../edit/use-canvas-edits.ts";
import { ArrowHands, DraggedArrow } from "./arrow-hands.tsx";
import { Cards } from "./card-list.tsx";
import type { CardModel } from "./cards.ts";
import { type Edge, usualHeight } from "./geometry.ts";
import { Ground, useOpenInSight } from "./ground.tsx";
import { HandWords } from "./hand-words.tsx";
import { Lines } from "./lines.tsx";
import { LoopWords } from "./loop-words.tsx";
import { placesKey } from "./moved-storage.ts";
import { type Layout, layoutOf } from "./places.ts";
import { Port } from "./port.tsx";
import { ShowCardContext } from "./show-card.ts";
import type { Covered } from "./stage.tsx";
import { Tidy } from "./tidy.tsx";
import type { CanvasHand } from "./tools.tsx";
import { useEditKeys, useViewKeys } from "./use-drawing-keys.ts";
import { useHands } from "./use-hands.ts";
import { useHeights } from "./use-heights.ts";
import { useMoved } from "./use-moved.ts";
import { useRoving } from "./use-roving.ts";
import { useView } from "./use-view.ts";

interface CanvasProps {
  /** The places of moved cards are kept for this piece of work, those of each path for themselves. */
  readonly workId: string;
  readonly workflow: Workflow;
  readonly run: RunView | null;
  readonly cards: readonly CardModel[];
  readonly covered: Covered;
  readonly openId: string | null;
  readonly onOpen: (stepId: string) => void;
  /** What stands inside a card that asks the person something. */
  readonly answers: (card: CardModel) => ReactNode;
  /** Changes how often a loop goes back at most. `null` where the drawing cannot be changed. */
  readonly onMax: ((loop: Loop, max: number) => void) | null;
  /** What the person can change right here, where `canChange` says that they can. */
  readonly edits: CanvasEdits;
  readonly canChange: boolean;
  /** The cards can be moved also where nothing can be changed: while a run works, and after it. */
  readonly canMove?: boolean;
  /** Steps can be added, also where the drawing itself stays as it is: that of a normal chat. */
  readonly canAdd: boolean;
  /** Filled with what the buttons under the drawing need. */
  readonly hand: RefObject<CanvasHand | null>;
}

// Where a usual card is lower than this on the screen, handles would hide it. It is asked of the zoom
// and not of each card, so that all cards of a drawing have their handles, or none.
const lowest = 44;

// Where to look when the drawing does not fit: at the open card, at the one that stands out, or at
// the row of the first card.
function cardsToShow({ cards, openId }: CanvasProps, { cards: places, rows, order }: Layout) {
  const place = places.get(openId ?? cards.find((card) => card.loud)?.step.id ?? "");
  if (place) return place;
  const row = rows.find((ids) => ids.includes(order[0] ?? "")) ?? [];
  const boxes = row.flatMap((id) => places.get(id) ?? []);
  if (boxes.length === 0) return null;
  return {
    left: Math.min(...boxes.map(({ left }) => left)),
    right: Math.max(...boxes.map(({ right }) => right)),
    top: Math.min(...boxes.map(({ top }) => top)),
    bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
  };
}

// The cards as they stand now: in their rows, or where the person put them.
function usePlacedCards(props: CanvasProps, root: RefObject<HTMLDivElement | null>) {
  const { workId, workflow, run } = props;
  const canMove = props.canChange || props.canMove === true;
  const isRun = run !== null;
  const measured = useHeights(root, workflow.steps.map(({ id }) => id).join(" "));
  const { heights, text } = measured;
  const key = placesKey(workId, run?.path);
  const moved = useMoved(key, workflow, measured, { canMove, isRun });
  const { places, draggedId: held } = moved;
  const layout = useMemo(
    () => layoutOf(workflow, heights, text, places, isRun ? { held } : null),
    [workflow, heights, text, places, isRun, held],
  );
  return { moved, layout, text, canMove, isRun };
}

// The drawing laid out as it is seen now, and everything that can be done with it.
function useCanvas(props: CanvasProps) {
  const { cards, covered, openId, edits, canChange, hand } = props;
  const ground = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const placed = usePlacedCards(props, root);
  const { moved, layout, text, canMove } = placed;
  const { places } = moved;
  const asked = new Map(
    cards.map(({ step, requests }) => [step.id, requests.map((one) => one.requestId).join(" ")]),
  );
  const follow = cardsToShow(props, layout);
  const seen = useView(ground, { drawing: layout, covered, text, follow, asked });
  const first = cards.find((card) => card.loud)?.step.id ?? layout.order[0];
  const roving = useRoving(root, layout, { first, openId });
  const hands = useHands({ ...placed, edits, seen, ground, root, openId }, roving.focus);
  useViewKeys(seen, roving);
  useEditKeys(hands, { canAdd: props.canAdd, openId });
  useOpenInSight(root, openId, seen.screen.width);
  // The place of a step that was removed waits for an undo, and is nothing to tidy.
  const canTidy = canMove && layout.order.some((id) => places.has(id));
  useImperativeHandle(hand, () => ({
    add: (kind) => hands.add(kind, openId),
    dropAgent: (at) => hands.dropAgent(at, null),
    aimAt: hands.aimAt,
  }));
  useImperativeHandle(use(ShowCardContext), () => (stepId) => {
    const place = layout.cards.get(stepId);
    if (place) seen.show(place);
  });
  const hasPorts = canChange && usualHeight * text * seen.view.scale >= lowest;
  return { ground, root, text, layout, places, seen, roving, hands, canMove, canTidy, hasPorts };
}

/** The ground with the drawing on it. It can be moved and zoomed, and the arrow keys go from card to card. */
export function Canvas(props: CanvasProps) {
  const { workflow, run, cards, covered, openId, onOpen, answers, onMax, edits, canChange } = props;
  const canvas = useCanvas(props);
  const { ground, root, text, layout, places, seen, roving, hands, canMove, canTidy, hasPorts } =
    canvas;
  const remove = (edge: Edge) => {
    seen.hold();
    edits.disconnect(edge);
    roving.focus(edge.to);
  };
  const plusAt = hasPorts ? openId : null;
  const handsOf = (id: string, name: string) => ({
    mark: hands.markOf(id),
    isMoved: places.has(id),
    port: hasPorts ? (
      <>
        <Port name={name} tabbable={roving.tabbable === id} {...hands.portOf(id)} />
        {plusAt === id ? <AddHere name={name} onAdd={(kind) => hands.addAfter(id, kind)} /> : null}
      </>
    ) : null,
  });
  const over = canMove ? (
    <HandWords hands={hands} edits={edits} bottom={covered.bottom + 14} />
  ) : null;
  return (
    <Ground
      {...{ ground, root, layout, text, seen, covered, over }}
      onKeyDown={canMove ? hands.onKeyDown : undefined}
      onEmpty={hands.giveUp}
      beside={canTidy ? <Tidy onTidy={hands.tidy} /> : null}
    >
      <Lines layout={layout} run={run} plusAt={plusAt} />
      <LoopWords layout={layout} workflow={workflow} run={run} onMax={onMax} />
      <Cards
        {...{ workflow, run, cards, layout, roving, openId, answers, handsOf }}
        onOpen={(id) => hands.choose(id) || onOpen(id)}
        press={hands.press}
      />
      {canChange ? (
        <ArrowHands
          layout={layout}
          nameOf={edits.nameOf}
          reachable={roving.tabbable}
          onRemove={remove}
        />
      ) : null}
      <DraggedArrow layout={layout} arrow={hands.arrow} />
    </Ground>
  );
}
