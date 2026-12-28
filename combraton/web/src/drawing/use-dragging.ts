import { type PointerEvent, type RefObject, useRef } from "react";

import type { CanvasEdits } from "../edit/use-canvas-edits.ts";
import type { Point } from "./geometry.ts";
import type { Layout } from "./places.ts";
import { cornerOf, type useMoved } from "./use-moved.ts";
import { usePress, type Way, wayBetween } from "./use-press.ts";
import type { useView } from "./use-view.ts";

/** What the hands on a drawing work with. */
export interface Parts {
  readonly edits: CanvasEdits;
  /** The cards can be moved, also where the drawing itself cannot be changed. */
  readonly canMove: boolean;
  /** Puts a card down with its corner at this point, from the middle of the first row. */
  readonly letGo: (stepId: string, corner: Point) => void;
  readonly moved: ReturnType<typeof useMoved>;
  readonly seen: ReturnType<typeof useView>;
  readonly layout: Layout;
  /** How large the text is: 2 for twice the usual size. */
  readonly text: number;
  readonly ground: RefObject<HTMLElement | null>;
  readonly root: RefObject<HTMLElement | null>;
  readonly openId: string | null;
}

/** An arrow that is being drawn: from which card, and where its end is while it is dragged. */
export interface NewArrow {
  readonly from: string;
  readonly to: Point | null;
}

const under = ({ x, y }: Point) => document.elementFromPoint(x, y);

/** The card at a point of the screen. */
export const cardUnder = (at: Point): string | null =>
  under(at)?.closest<HTMLElement>("[data-step]")?.dataset.step ?? null;

/** Where a point of the screen is on the drawing, from the middle of the first row. */
export function ownPoint({ root, seen, layout }: Parts, { x, y }: Point): Point {
  const { left, top } = root.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
  const { scale } = seen.view;
  return { x: (x - left) / scale - layout.origin.x, y: (y - top) / scale - layout.origin.y };
}

// Where the corner of a card is: it moves with the point where the pointer took hold of it.
function useCorner(parts: Parts) {
  const grip = useRef<Point>({ x: 0, y: 0 });
  return (id: string, { at, from }: Way, isFirst = false): Point | null => {
    const box = parts.layout.cards.get(id);
    if (!box) return null;
    if (isFirst) {
      const [corner, start] = [cornerOf(box, parts.layout.origin), ownPoint(parts, from)];
      grip.current = { x: start.x - corner.x, y: start.y - corner.y };
    }
    const point = ownPoint(parts, at);
    return { x: point.x - grip.current.x, y: point.y - grip.current.y };
  };
}

// Shorter than this, an arrow to the empty ground was a hand that slipped.
const shortest = 40;

/**
 * A card by itself or the button that opens it. What else stands inside a card, such as its answers
 * and a note, has its own use for a press and for the keys, and moves no card.
 */
export const cardItself = "[data-step], [data-step] > button:not([data-port])";

type Pressed = { readonly kind: "card" | "arrow"; readonly id: string };

function findPressed({ target, pointerType }: PointerEvent<HTMLElement>): Pressed | null {
  const at = target as Element;
  const id = at.closest<HTMLElement>("[data-step]")?.dataset.step;
  if (id === undefined) return null;
  if (at.closest("[data-port]")) return { kind: "arrow", id };
  // A finger moves the ground.
  return pointerType === "touch" || !at.matches(cardItself) ? null : { kind: "card", id };
}

interface Heard {
  readonly onArrow: (arrow: NewArrow | null) => void;
  /** The card that an arrow would go to now. */
  readonly onAim: (stepId: string | null) => void;
  /** An arrow from this card was let go where no card is. */
  readonly onGround: (at: Point, from: string) => void;
  /** It was let go on its own handle, which is a click there. */
  readonly onHandle: (stepId: string) => void;
}

/** Dragging a card moves it, and dragging the round handle below it draws an arrow. */
export function useDragging(parts: Parts, { onArrow, onAim, onGround, onHandle }: Heard) {
  const { edits, moved, seen, canMove, letGo } = parts;
  const cornerOfCard = useCorner(parts);
  const stop = () => {
    onArrow(null);
    onAim(null);
    moved.putBack();
  };
  const dropArrow = (from: string, way: Way) => {
    const to = cardUnder(way.at);
    if (to === null) {
      if (wayBetween(way.at, way.from) >= shortest) onGround(way.at, from);
    } else if (to !== from) edits.connect({ from, to });
    else if (under(way.at)?.closest("[data-port]")) onHandle(from);
  };
  return usePress<Pressed>({
    canDrag: canMove,
    find: findPressed,
    onMove: ({ kind, id }, way, isFirst) => {
      // A run can begin while an arrow is drawn, and then there is nothing to connect.
      if (kind === "arrow" && edits.workflow === null) return;
      if (isFirst) seen.hold();
      if (kind === "card") {
        const corner = cornerOfCard(id, way, isFirst);
        if (corner) moved.drag(id, corner);
        return;
      }
      onArrow({ from: id, to: ownPoint(parts, way.at) });
      onAim(cardUnder(way.at));
    },
    onDrop: ({ kind, id }, way) => {
      const corner = kind === "card" ? cornerOfCard(id, way) : null;
      stop();
      if (corner) letGo(id, corner);
      else if (kind === "arrow") dropArrow(id, way);
    },
    onCancel: stop,
  });
}
