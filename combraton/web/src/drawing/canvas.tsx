import type { Loop, Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import {
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";

import { Card } from "./card.tsx";
import { type CardModel, spokenLabel } from "./cards.ts";
import { Lines } from "./lines.tsx";
import { LoopWords } from "./loop-words.tsx";
import { type Layout, layoutOf } from "./places.ts";
import { type Covered, groundDots } from "./stage.tsx";
import { spokenPath, type Whose } from "./two-paths.ts";
import { useHeights } from "./use-heights.ts";
import { useRoving } from "./use-roving.ts";
import { useView } from "./use-view.ts";
import type { Progress } from "./words.ts";
import { Zoom, zoomKey } from "./zoom.tsx";

interface CanvasProps {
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
}

// The column of the three zoom buttons with some room around it, at the usual size of the text.
const zoomHeight = 130;

// Where to look when the drawing does not fit: at the open card, or at the one that stands out.
function cardToShow({ cards, openId }: CanvasProps, { cards: places }: Layout) {
  const place = places.get(openId ?? cards.find((card) => card.loud)?.step.id ?? "");
  return place ?? null;
}

/** The ground with the drawing on it. It can be moved and zoomed, and the arrow keys go from card to card. */
export function Canvas(props: CanvasProps) {
  const { workflow, run, cards, covered, openId, onMax } = props;
  const ground = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const { heights, text } = useHeights(root, workflow.steps.map(({ id }) => id).join(" "));
  const layout = useMemo(() => layoutOf(workflow, heights, text), [workflow, heights, text]);
  const asked = new Map(
    cards.map(({ step, requests }) => [step.id, requests.map((one) => one.requestId).join(" ")]),
  );
  const follow = cardToShow(props, layout);
  const seen = useView(ground, { drawing: layout, covered, follow, asked });
  useOpenInSight(root, openId, seen.screen.width);
  return (
    <Ground {...{ ground, root, layout, text, seen, covered }}>
      <Lines layout={layout} run={run} />
      <LoopWords layout={layout} workflow={workflow} run={run} onMax={onMax} />
      <Cards {...props} layout={layout} root={root} />
    </Ground>
  );
}

// A card that comes into sight keeps clear of what lies over the ground.
const clearOf = ({ top, bottom, left }: Covered) =>
  `${top + 12}px 16px ${bottom + 12}px ${left + 16}px`;

interface GroundProps {
  readonly ground: RefObject<HTMLDivElement | null>;
  readonly root: RefObject<HTMLDivElement | null>;
  readonly layout: Layout;
  /** How large the person has made the text: 2 for twice the usual size. */
  readonly text: number;
  readonly seen: ReturnType<typeof useView>;
  readonly covered: Covered;
  readonly children: ReactNode;
}

/** The ground of a drawing, with the buttons and the keys that zoom it. */
export function Ground(props: GroundProps) {
  const { seen, covered, text } = props;
  const zoomByKey = (event: KeyboardEvent) => {
    if ((event.target as Element).matches("input, textarea, select")) return;
    const asked = zoomKey(event);
    if (asked === "fit") seen.fit();
    else if (asked !== null) seen.zoom(asked);
  };
  const free = seen.screen.height - covered.top - covered.bottom;
  return (
    // It takes the keyboard when the empty ground is clicked, so that the keys work there too.
    <div tabIndex={-1} onKeyDown={zoomByKey} className="absolute inset-0 outline-none">
      <Dotted {...props} />
      <Zoom
        bottom={covered.bottom + 14}
        flat={free < zoomHeight * text}
        onZoom={seen.zoom}
        onFit={seen.fit}
      />
    </div>
  );
}

// The dots reach much further than the drawing, which stands on them as large as it is seen.
function Dotted({ ground, root, layout, seen, covered, children }: GroundProps) {
  const { view, around, holdStill, drag } = seen;
  // While a note is written on a card, the card may grow, but nothing moves under the hand.
  const focused = (event: FocusEvent) => {
    const field = (event.target as Element).closest("input, textarea");
    const card = field?.closest<HTMLElement>("[data-step]");
    if (card?.dataset.step) holdStill(card.dataset.step);
  };
  const { width, height } = layout;
  const size = {
    width: width * view.scale + 2 * around.x,
    height: height * view.scale + 2 * around.y,
  };
  const place = { left: around.x, top: around.y, width, height };
  return (
    <div
      ref={ground}
      {...drag}
      onFocus={focused}
      style={{ scrollPadding: clearOf(covered) }}
      className="absolute inset-0 cursor-grab overflow-auto overscroll-none [scrollbar-width:none] data-moving:cursor-grabbing"
    >
      <div className={`relative select-none ${groundDots}`} style={size}>
        <div
          ref={root}
          role="group"
          aria-label="The drawing"
          className="absolute origin-top-left"
          style={{ ...place, transform: `scale(${view.scale})` }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

/** Brings a card that is opened into sight beside its panel. */
export function useOpenInSight(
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

type CardsProps = Omit<CanvasProps, "covered" | "onMax" | "run"> & {
  readonly run: Progress | null;
  readonly layout: Layout;
  readonly root: RefObject<HTMLDivElement | null>;
  /** On a drawing of two paths: whose card this is. */
  readonly whoseOf?: (id: string) => Whose;
  /** On a drawing of two paths: the card that the keyboard goes to when this one is no longer there. */
  readonly heirOf?: (id: string) => string;
};

/** The cards, in the order in which the keyboard and a screen reader go through them. */
export function Cards({
  workflow,
  run,
  cards,
  openId,
  onOpen,
  answers,
  layout,
  root,
  whoseOf,
  heirOf,
}: CardsProps) {
  const { rows, cards: places } = layout;
  const first = cards.find((card) => card.loud)?.step.id ?? rows[0]?.[0];
  const { tabbable, setFocused, move } = useRoving(root, layout, { first, openId, heirOf });
  const nameOf = (id: string) => workflow.steps.find((step) => step.id === id)?.name ?? id;
  return (
    <div className="contents" onKeyDown={move}>
      {rows.flat().map((id) => {
        const card = cards.find((one) => one.step.id === id);
        const place = places.get(id);
        if (!card || !place) return null;
        const whose = whoseOf?.(id);
        const said = spokenLabel(card, card.step.after.map(nameOf));
        return (
          <Card
            key={id}
            card={card}
            place={place}
            draft={run === null}
            whose={whose}
            label={whose ? `${spokenPath(card, whose)}. ${said}` : said}
            open={openId === id}
            tabbable={tabbable === id}
            onOpen={() => onOpen(id)}
            onFocus={() => setFocused(id)}
          >
            {answers(card)}
          </Card>
        );
      })}
    </div>
  );
}
