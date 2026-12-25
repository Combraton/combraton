import type { Loop, Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import {
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  use,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";

import type { CanvasEdits } from "../edit/use-canvas-edits.ts";
import { ArrowHands, DraggedArrow } from "./arrow-hands.tsx";
import { Card } from "./card.tsx";
import { type CardModel, spokenLabel } from "./cards.ts";
import { type Edge, usualHeight } from "./geometry.ts";
import { HandWords } from "./hand-words.tsx";
import { Lines } from "./lines.tsx";
import { LoopWords } from "./loop-words.tsx";
import { type Layout, layoutOf } from "./places.ts";
import { Port } from "./port.tsx";
import { ShowCardContext } from "./show-card.ts";
import { type Covered, groundDots } from "./stage.tsx";
import { Tidy } from "./tidy.tsx";
import type { CanvasHand } from "./tools.tsx";
import { useHands } from "./use-hands.ts";
import { useHeights } from "./use-heights.ts";
import { useMoved } from "./use-moved.ts";
import { useRoving } from "./use-roving.ts";
import { useView } from "./use-view.ts";
import type { Around, View } from "./view.ts";
import { Zoom, zoomKey } from "./zoom.tsx";

interface CanvasProps {
  /** The places of moved cards are kept for this piece of work. */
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
  /** Filled with what the buttons under the drawing need. */
  readonly hand: RefObject<CanvasHand | null>;
}

// The column of the three zoom buttons with some room around it, at the usual size of the text.
const zoomHeight = 130;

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

// The drawing laid out as it is seen now, and everything that can be done with it.
function useCanvas(props: CanvasProps) {
  const { workId, workflow, run, cards, covered, openId, edits, canChange, hand } = props;
  const ground = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const measured = useHeights(root, workflow.steps.map(({ id }) => id).join(" "));
  const { heights, text } = measured;
  const moved = useMoved(workId, workflow, measured, canChange);
  const { places } = moved;
  const isRun = run !== null;
  const layout = useMemo(
    () => layoutOf(workflow, heights, text, places, isRun),
    [workflow, heights, text, places, isRun],
  );
  const asked = new Map(
    cards.map(({ step, requests }) => [step.id, requests.map((one) => one.requestId).join(" ")]),
  );
  const follow = cardsToShow(props, layout);
  const seen = useView(ground, { drawing: layout, covered, follow, asked });
  const first = cards.find((card) => card.loud)?.step.id ?? layout.order[0];
  const roving = useRoving(root, layout.rows, first, openId);
  const hands = useHands({ edits, moved, seen, layout, text, ground, root, openId }, roving.focus);
  useOpenInSight(root, openId, seen.screen.width);
  // The place of a step that was removed waits for an undo, and is nothing to tidy.
  const canTidy = canChange && layout.order.some((id) => places.has(id));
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
  const isLow = seen.screen.height - covered.top - covered.bottom < zoomHeight * text;
  return { ground, root, layout, places, seen, roving, hands, canTidy, hasPorts, isLow };
}

/** The ground with the drawing on it. It can be moved and zoomed, and the arrow keys go from card to card. */
export function Canvas(props: CanvasProps) {
  const { workflow, run, covered, onMax, edits, canChange } = props;
  const canvas = useCanvas(props);
  const { layout, seen, roving, hands } = canvas;
  const onKeyDown = (event: KeyboardEvent) => {
    if ((event.target as Element).matches("input, textarea, select")) return;
    if (canChange) hands.onKeyDown(event);
    const asked = zoomKey(event);
    if (asked === "fit") seen.fit();
    else if (asked !== null) seen.zoom(asked);
  };
  const remove = (edge: Edge) => {
    seen.hold();
    edits.disconnect(edge);
    roving.focus(edge.to);
  };
  return (
    // It takes the keyboard when the empty ground is clicked, so that the keys work there too.
    <div tabIndex={-1} onKeyDown={onKeyDown} className="absolute inset-0 outline-none">
      <Ground {...canvas} covered={covered} onEmpty={hands.giveUp}>
        <Lines layout={layout} run={run} />
        <LoopWords layout={layout} workflow={workflow} run={run} onMax={onMax} />
        <Cards {...props} {...canvas} />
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
      <Zoom
        bottom={covered.bottom + 14}
        flat={canvas.isLow}
        onZoom={seen.zoom}
        onFit={seen.fit}
        beside={canvas.canTidy ? <Tidy onTidy={hands.tidy} /> : null}
      />
      {canChange ? <HandWords hands={hands} edits={edits} bottom={covered.bottom + 14} /> : null}
    </div>
  );
}

function groundStyles({ width, height, origin }: Layout, { scale }: View, around: Around) {
  const size = {
    width: width * scale + around.left + around.right,
    height: height * scale + around.top + around.bottom,
    // The dots stay under the cards, also when the ground becomes larger on the left.
    backgroundPosition: `${around.left + origin.x * scale}px ${around.top + origin.y * scale}px`,
  };
  const place = {
    left: around.left,
    top: around.top,
    width,
    height,
    transform: `scale(${scale})`,
    // What a person can hit is never smaller than 24 px on the screen.
    "--hit": `${Math.max(24, Math.ceil(24 / scale))}px`,
  } as CSSProperties;
  return { size, place };
}

// The dotted ground, much larger than the drawing, and the drawing on it as large as it is seen.
function Ground({
  ground,
  root,
  layout,
  seen: { view, around, holdStill, drag },
  covered,
  onEmpty,
  children,
}: {
  readonly ground: RefObject<HTMLDivElement | null>;
  readonly root: RefObject<HTMLDivElement | null>;
  readonly layout: Layout;
  readonly seen: ReturnType<typeof useView>;
  readonly covered: Covered;
  /** The empty ground was clicked. */
  readonly onEmpty: () => void;
  readonly children: ReactNode;
}) {
  // While a note is written on a card, the card may grow, but nothing moves under the hand.
  const focused = (event: FocusEvent) => {
    const field = (event.target as Element).closest("input, textarea");
    const card = field?.closest<HTMLElement>("[data-step]");
    if (card?.dataset.step) holdStill(card.dataset.step);
  };
  const { size, place } = groundStyles(layout, view, around);
  return (
    <div
      ref={ground}
      {...drag}
      onFocus={focused}
      onClick={({ target }) => {
        if (!(target as Element).closest("[data-step], [role='button'], button")) onEmpty();
      }}
      style={{ scrollPadding: `${covered.top + 12}px 16px ${covered.bottom + 12}px` }}
      className="absolute inset-0 cursor-grab overflow-auto overscroll-none [scrollbar-width:none] data-moving:cursor-grabbing"
    >
      <div className={`relative select-none ${groundDots}`} style={size}>
        <div
          ref={root}
          role="group"
          aria-label="The drawing"
          className="absolute origin-top-left"
          style={place}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

// A card that is opened comes into sight beside its panel.
function useOpenInSight(
  root: RefObject<HTMLElement | null>,
  openId: string | null,
  /** The panel takes some of it, a moment after the card was opened. */
  width: number,
) {
  useLayoutEffect(() => {
    if (openId === null || width === 0) return;
    const card = root.current?.querySelector(`[data-step="${CSS.escape(openId)}"]`);
    card?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [root, openId, width]);
}

function Cards({
  workflow,
  run,
  cards,
  openId,
  onOpen,
  answers,
  layout,
  places,
  roving: { tabbable, setFocused, move },
  hands,
  hasPorts,
}: CanvasProps &
  Pick<ReturnType<typeof useCanvas>, "layout" | "places" | "roving" | "hands" | "hasPorts">) {
  const nameOf = (id: string) => workflow.steps.find((step) => step.id === id)?.name ?? id;
  return (
    <div className="contents" onKeyDown={move} {...hands.press}>
      {layout.order.map((id) => {
        const card = cards.find((one) => one.step.id === id);
        const place = layout.cards.get(id);
        if (!card || !place) return null;
        return (
          <Card
            key={id}
            card={card}
            place={place}
            draft={run === null}
            label={spokenLabel(card, card.step.after.map(nameOf))}
            open={openId === id}
            tabbable={tabbable === id}
            onOpen={() => hands.choose(id) || onOpen(id)}
            onFocus={() => setFocused(id)}
            mark={hands.markOf(id)}
            isMoved={places.has(id)}
            port={
              hasPorts && (
                <Port name={nameOf(id)} tabbable={tabbable === id} {...hands.portOf(id)} />
              )
            }
          >
            {answers(card)}
          </Card>
        );
      })}
    </div>
  );
}
