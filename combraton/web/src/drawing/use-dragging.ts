import { type PointerEvent, type RefObject, useState } from "react";

import type { CanvasEdits } from "../edit/use-canvas-edits.ts";
import type { Point } from "./geometry.ts";
import type { Layout } from "./places.ts";
import { cornerOf, type useMoved } from "./use-moved.ts";
import { usePress } from "./use-press.ts";
import type { useView } from "./use-view.ts";

/** What the hands on a drawing work with. */
export interface Parts {
  readonly edits: CanvasEdits;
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

/** The card at a point of the screen. */
export const cardUnder = ({ x, y }: Point): string | null =>
  document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-step]")?.dataset.step ?? null;

/** Where a point of the screen is on the drawing, from the middle of the first row. */
export function ownPoint({ root, seen, layout }: Parts, { x, y }: Point): Point {
  const { left, top } = root.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
  const { scale } = seen.view;
  return { x: (x - left) / scale - layout.origin.x, y: (y - top) / scale - layout.origin.y };
}

// The card moves with the point where the pointer took hold of it.
function useCardDrag(parts: Parts) {
  const { moved, layout } = parts;
  const [grip, setGrip] = useState<Point>({ x: 0, y: 0 });
  return (
    id: string,
    { at, from }: { readonly at: Point; readonly from: Point },
    isFirst: boolean,
  ) => {
    const box = layout.cards.get(id);
    if (!box) return;
    let held = grip;
    if (isFirst) {
      const [corner, start] = [cornerOf(box, layout.origin), ownPoint(parts, from)];
      held = { x: start.x - corner.x, y: start.y - corner.y };
      setGrip(held);
    }
    const point = ownPoint(parts, at);
    moved.drag(id, { x: point.x - held.x, y: point.y - held.y });
  };
}

type Pressed = { readonly kind: "card" | "arrow"; readonly id: string };

function findPressed({ target, pointerType }: PointerEvent<HTMLElement>): Pressed | null {
  const at = target as Element;
  const id = at.closest<HTMLElement>("[data-step]")?.dataset.step;
  if (id === undefined) return null;
  if (at.closest("[data-port]")) return { kind: "arrow", id };
  // A finger moves the ground.
  return pointerType === "touch" ? null : { kind: "card", id };
}

/** Dragging a card moves it, and dragging the round handle below it draws an arrow. */
export function useDragging(
  parts: Parts,
  {
    onArrow,
    onAim,
    onGround,
  }: {
    readonly onArrow: (arrow: NewArrow | null) => void;
    /** The card that an arrow would go to now. */
    readonly onAim: (stepId: string | null) => void;
    /** An arrow from this card was let go where no card is. */
    readonly onGround: (at: Point, from: string) => void;
  },
) {
  const { edits, moved, seen } = parts;
  const dragCard = useCardDrag(parts);
  const stop = () => {
    onArrow(null);
    onAim(null);
    moved.putBack();
  };
  return usePress<Pressed>({
    find: findPressed,
    onMove: ({ kind, id }, way, isFirst) => {
      if (isFirst) seen.hold();
      if (kind === "card") {
        dragCard(id, way, isFirst);
        return;
      }
      onArrow({ from: id, to: ownPoint(parts, way.at) });
      onAim(cardUnder(way.at));
    },
    onDrop: ({ kind, id }, at) => {
      if (kind === "card") {
        moved.drop();
        return;
      }
      const card = cardUnder(at);
      stop();
      if (card === null) onGround(at, id);
      else edits.connect({ from: id, to: card });
    },
    onCancel: stop,
  });
}
