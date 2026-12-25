import type { Loop, Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import {
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";

import type { CanvasEdits } from "../edit/use-canvas-edits.ts";
import { ArrowHands, DraggedArrow } from "./arrow-hands.tsx";
import { Card } from "./card.tsx";
import { type CardModel, spokenLabel } from "./cards.ts";
import type { Edge } from "./geometry.ts";
import { Lines } from "./lines.tsx";
import { LoopWords } from "./loop-words.tsx";
import { type Layout, layoutOf } from "./places.ts";
import { Port } from "./port.tsx";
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

// Where to look when the drawing does not fit: at the open card, or at the one that stands out.
function cardToShow({ cards, openId }: CanvasProps, { cards: places }: Layout) {
  const place = places.get(openId ?? cards.find((card) => card.loud)?.step.id ?? "");
  return place ?? null;
}

// The drawing laid out as it is seen now, and everything that can be done with it.
function useCanvas(props: CanvasProps) {
  const { workId, workflow, cards, covered, openId, edits, canChange, hand } = props;
  const ground = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const measured = useHeights(root, workflow.steps.map(({ id }) => id).join(" "));
  const { heights, text } = measured;
  const moved = useMoved(workId, workflow, measured, canChange);
  const { places } = moved;
  const layout = useMemo(
    () => layoutOf(workflow, heights, text, places),
    [workflow, heights, text, places],
  );
  const asked = cards.flatMap(({ requests }) => requests.map(({ requestId }) => requestId));
  const follow = cardToShow(props, layout);
  const seen = useView(ground, { drawing: layout, covered, follow, asked: asked.join(" ") });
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
  return { ground, root, layout, seen, roving, hands, canTidy };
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
      <Ground {...canvas} covered={covered}>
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
      <Zoom bottom={covered.bottom + 14} onZoom={seen.zoom} onFit={seen.fit} />
      {canvas.canTidy ? <Tidy bottom={covered.bottom + 14} onTidy={hands.tidy} /> : null}
      {canChange ? <HandWords hands={hands} edits={edits} bottom={covered.bottom + 14} /> : null}
    </div>
  );
}

// What to do next while an arrow is drawn with the keys, and what a screen reader hears of a move.
function HandWords({
  hands: { arrow, told },
  edits,
  bottom,
}: {
  readonly hands: ReturnType<typeof useHands>;
  readonly edits: CanvasEdits;
  readonly bottom: number;
}) {
  const isChoosing = arrow !== null && arrow.to === null;
  return (
    <>
      <p role="status" className="sr-only">
        {told}
      </p>
      <p
        role="status"
        style={{ bottom }}
        className={
          isChoosing
            ? "pointer-events-none absolute left-1/2 z-10 w-max max-w-[min(600px,calc(100%-140px))] -translate-x-1/2 rounded-[10px] border border-primary bg-card px-3.5 py-2 text-sm shadow-raised"
            : "sr-only"
        }
      >
        {isChoosing
          ? `Choose the step after ${edits.nameOf(arrow.from)}, with a click or with the arrow keys and Enter. Escape ends this.`
          : ""}
      </p>
    </>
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
  children,
}: {
  readonly ground: RefObject<HTMLDivElement | null>;
  readonly root: RefObject<HTMLDivElement | null>;
  readonly layout: Layout;
  readonly seen: ReturnType<typeof useView>;
  readonly covered: Covered;
  readonly children: ReactNode;
}) {
  // While a note is written on a card, the card may grow, but nothing moves under the hand.
  const focused = (event: FocusEvent) => {
    if ((event.target as Element).matches("input, textarea")) holdStill();
  };
  const { size, place } = groundStyles(layout, view, around);
  return (
    <div
      ref={ground}
      {...drag}
      onFocus={focused}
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
  canChange,
  layout,
  roving: { tabbable, setFocused, move },
  hands,
}: CanvasProps & Pick<ReturnType<typeof useCanvas>, "layout" | "roving" | "hands">) {
  const nameOf = (id: string) => workflow.steps.find((step) => step.id === id)?.name ?? id;
  return (
    <div className="contents" onKeyDown={move} {...(canChange ? hands.press : {})}>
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
            port={
              canChange ? (
                <Port
                  name={nameOf(id)}
                  tabbable={tabbable === id}
                  isOn={hands.arrow?.from === id}
                  onConnect={() => hands.connectFrom(id)}
                />
              ) : null
            }
          >
            {answers(card)}
          </Card>
        );
      })}
    </div>
  );
}
