// The ground of a drawing: what stands on it can be moved and zoomed.
import {
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
} from "react";

import type { Layout } from "./places.ts";
import { type Covered, groundDots } from "./stage.tsx";
import type { useView } from "./use-view.ts";
import type { Around, View } from "./view.ts";
import { Zoom, zoomKey } from "./zoom.tsx";

// The column of the three zoom buttons with some room around it, at the usual size of the text.
const zoomHeight = 130;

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
  /** Keys that do something else than zoom. */
  readonly onKeyDown?: ((event: KeyboardEvent) => void) | undefined;
  /** The empty ground was clicked. */
  readonly onEmpty?: () => void;
  /** A button beside those that zoom. */
  readonly beside?: ReactNode;
  /** What lies over the ground and does not move with it. */
  readonly over?: ReactNode;
  readonly children: ReactNode;
}

/** The ground of a drawing, with the buttons and the keys that zoom it. */
export function Ground(props: GroundProps) {
  const { seen, covered, text, onKeyDown, beside, over } = props;
  const pressed = (event: KeyboardEvent) => {
    if ((event.target as Element).matches("input, textarea, select")) return;
    onKeyDown?.(event);
    const asked = zoomKey(event);
    if (asked === "fit") seen.fit();
    else if (asked !== null) seen.zoom(asked);
  };
  const free = seen.screen.height - covered.top - covered.bottom;
  return (
    // It takes the keyboard when the empty ground is clicked, so that the keys work there too.
    <div tabIndex={-1} onKeyDown={pressed} className="absolute inset-0 outline-none">
      <Dotted {...props} />
      <Zoom
        bottom={covered.bottom + 14}
        flat={free < zoomHeight * text}
        onZoom={seen.zoom}
        onFit={seen.fit}
        beside={beside}
      />
      {over}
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
      style={{ scrollPadding: clearOf(covered) }}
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
    card?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [root, openId, width]);
}
