import {
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import type { Point } from "./geometry.ts";

/** Where the pointer is now and where it was pressed, on the screen. */
interface Way {
  readonly at: Point;
  readonly from: Point;
}

interface Dragging<What> {
  /** What this press can drag, or `null`. */
  readonly find: (event: PointerEvent<HTMLElement>) => What | null;
  /** `isFirst` when the drag begins with this move. */
  readonly onMove: (what: What, way: Way, isFirst: boolean) => void;
  readonly onDrop: (what: What, at: Point) => void;
  readonly onCancel: (what: What) => void;
}

// A hand is never quite still: a press that moves less than this is a click.
const still = 4;

const pointOf = ({ clientX: x, clientY: y }: PointerEvent): Point => ({ x, y });

// Escape gives a drag up, and does nothing else then.
function useEscape(isDragging: boolean, giveUp: () => void) {
  const pressed = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    giveUp();
  });
  useEffect(() => {
    if (!isDragging) return undefined;
    const ends = new AbortController();
    const listen = { capture: true, signal: ends.signal };
    window.addEventListener("keydown", (event) => pressed(event), listen);
    return () => ends.abort();
  }, [isDragging]);
}

// A click that ends a drag is none, so that a card does not open when it is let go.
function useNoClick() {
  const wasDragged = useRef(false);
  const mark = (dragged: boolean) => {
    wasDragged.current = dragged;
  };
  const onClickCapture = (event: MouseEvent<HTMLElement>) => {
    // A click with the keyboard has no count.
    if (wasDragged.current && event.detail > 0) {
      event.preventDefault();
      event.stopPropagation();
    }
    wasDragged.current = false;
  };
  return { mark, onClickCapture };
}

/** Dragging with the pointer. A press that does not move stays a click, and Escape gives a drag up. */
export function usePress<What>({ find, onMove, onDrop, onCancel }: Dragging<What>) {
  const press = useRef<{
    readonly what: What;
    readonly from: Point;
    readonly moves: boolean;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const { mark, onClickCapture } = useNoClick();
  const end = () => {
    const last = press.current;
    press.current = null;
    setIsDragging(false);
    return last?.moves ? last : null;
  };
  const cancel = () => {
    const last = end();
    if (last) onCancel(last.what);
  };
  useEscape(isDragging, cancel);
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      mark(false);
      const what = event.button === 0 ? find(event) : null;
      press.current = what && { what, from: pointOf(event), moves: false };
      // At once, because a quick hand has left it with the first move. It is the very thing that was
      // pressed, so that a click still reaches it.
      if (what) (event.target as Element).setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const now = press.current;
      if (!now) return;
      const at = pointOf(event);
      const isFirst = !now.moves;
      if (isFirst && Math.hypot(at.x - now.from.x, at.y - now.from.y) < still) return;
      if (isFirst) {
        press.current = { ...now, moves: true };
        mark(true);
        setIsDragging(true);
      }
      onMove(now.what, { at, from: now.from }, isFirst);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const last = end();
      if (last) onDrop(last.what, pointOf(event));
    },
    onPointerCancel: cancel,
    onClickCapture,
  };
}
