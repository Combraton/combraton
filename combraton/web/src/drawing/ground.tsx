// The ground of a drawing: what stands on it can be moved and zoomed.
import {
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
} from "react";

import { scrollIntoSight } from "../parts/into-sight.ts";
import { hidesOne, isLarger } from "./in-sight.ts";
import { type LargeCard, LargeLine } from "./large-line.tsx";
import type { Layout } from "./places.ts";
import { SmallMap } from "./small-map.tsx";
import { type Covered, groundDots } from "./stage.tsx";
import type { useView } from "./use-view.ts";
import { type Around, freeGround, readable, type View, zoomColumn } from "./view.ts";
import { Zoom } from "./zoom.tsx";

// A card that comes into sight keeps clear of what lies over the ground.
const clearOf = ({ top, bottom, left }: Covered, right: number) =>
  `${top + 12}px ${right + 16}px ${bottom + 12}px ${left + 16}px`;

interface GroundProps {
  readonly ground: RefObject<HTMLDivElement | null>;
  readonly root: RefObject<HTMLDivElement | null>;
  readonly layout: Layout;
  /** How large the person has made the text: 2 for twice the usual size. */
  readonly text: number;
  readonly seen: ReturnType<typeof useView>;
  readonly covered: Covered;
  /** What is said of the cards where the drawing is larger than its place. */
  readonly cards: readonly LargeCard[];
  /** What is counted there: cards, where two paths stand side by side. */
  readonly counts?: "step" | "card";
  /** The keys that move a card, and Escape while an arrow is drawn. */
  readonly onKeyDown?: ((event: KeyboardEvent) => void) | undefined;
  /** The empty ground was clicked. */
  readonly onEmpty?: () => void;
  /** A button beside those that zoom. */
  readonly beside?: ReactNode;
  /** What lies over the ground and does not move with it. */
  readonly over?: ReactNode;
  readonly children: ReactNode;
}

/** The ground of a drawing, with the buttons that zoom it. */
export function Ground(props: GroundProps) {
  const { seen, covered, text, onKeyDown, beside, over } = props;
  const free = seen.screen.height - covered.top - covered.bottom;
  const isLarge = hasNoRoom(props);
  return (
    <>
      {isLarge ? <LargeLine {...props} /> : null}
      {/* It takes the keyboard when the empty ground is clicked, away from a card. */}
      <div tabIndex={-1} onKeyDown={onKeyDown} className="absolute inset-0 outline-none">
        <Dotted {...props} />
        <Zoom
          bottom={covered.bottom + 14}
          flat={free < zoomColumn.height * text}
          seen={seen}
          beside={beside}
          map={isLarge ? <SmallMap {...props} /> : null}
          isInLine={isUnderZoom(props)}
        />
        {over}
      </div>
    </>
  );
}

// Whether there is no room beside the drawing for the zoom buttons, also at the smallest size that can
// be read. It asks for nothing that the line over the drawing changes, so they never go to and fro.
const isUnderZoom = ({ seen: { screen }, covered, layout, text }: GroundProps): boolean => {
  const free = freeGround(screen, { ...covered, right: zoomColumn.width * text });
  return screen.width > 0 && layout.width * readable > free.width;
};

// On a lower ground than this the line about a large drawing would take too much of it.
const lowest = 240;

// Asked of the page without the line: else it would go because of the room that it takes itself. A drawing
// can have room for all its cards and still open with one of them out of sight, at the side of a phone.
const hasNoRoom = ({ seen: { bare }, layout, text }: GroundProps): boolean =>
  bare.free.height >= lowest * text &&
  (isLarger(layout, bare.scale, bare.room) ||
    (bare.opens !== null && hidesOne(layout, bare.opens)));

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
function Dotted({ ground, root, layout, seen, covered, onEmpty, children }: GroundProps) {
  const { view, around, holdStill, drag } = seen;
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
        if (!(target as Element).closest("[data-step], [role='button'], button")) onEmpty?.();
      }}
      style={{ scrollPadding: clearOf(covered, seen.right) }}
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
    scrollIntoSight(card, { block: "nearest", inline: "nearest" });
  }, [root, openId, width]);
}
