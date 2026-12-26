import {
  type MouseEvent,
  type PointerEvent as PointerDown,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import type { Point } from "./geometry.ts";

/** Where the pointer is now and where it was pressed, on the screen. */
export interface Way {
  readonly at: Point;
  readonly from: Point;
}

interface Dragging<What> {
  /** While it is `false` nothing can be dragged, and a drag that has begun is given up. */
  readonly canDrag?: boolean;
  /** What this press can drag, or `null`. */
  readonly find: (event: PointerDown<HTMLElement>) => What | null;
  /** `isFirst` when the drag begins with this move. */
  readonly onMove: (what: What, way: Way, isFirst: boolean) => void;
  /** It was let go. `onMove` has heard of that place already. */
  readonly onDrop: (what: What, way: Way) => void;
  readonly onCancel: (what: What) => void;
}

// The one press there is, of one finger or of the main button of the mouse.
interface Press<What> extends Way {
  readonly what: What;
  readonly pointerId: number;
  /** It is a drag. Before that it can still become a click. */
  readonly moves: boolean;
}

// A hand is never quite still: a press that moves less than this is a click.
const still = 4;

const pointOf = ({ clientX: x, clientY: y }: { clientX: number; clientY: number }): Point => ({
  x,
  y,
});

/** How far apart two points are. */
export const wayBetween = (one: Point, other: Point) =>
  Math.hypot(one.x - other.x, one.y - other.y);

// Everything that can happen to a press after it began. The window hears of it too when the card
// under the pointer is gone, or when the pointer has left the page.
const heardOf = [
  "pointermove",
  "pointerup",
  "pointercancel",
  "lostpointercapture",
  "keydown",
  "blur",
  "scroll",
];

function useWindow(isOn: boolean, hear: (event: Event) => void, onOff: () => void) {
  const heard = useEffectEvent(hear);
  const off = useEffectEvent(onOff);
  useEffect(() => {
    if (!isOn) return undefined;
    const ends = new AbortController();
    const listen = { capture: true, signal: ends.signal };
    for (const kind of heardOf) window.addEventListener(kind, (event) => heard(event), listen);
    return () => {
      ends.abort();
      off();
    };
  }, [isOn]);
}

// The press itself. `end` is the only way out of it: it was let go at a point, or it is given up.
function useOnePress<What>({
  onMove,
  onDrop,
  onCancel,
}: Pick<Dragging<What>, "onMove" | "onDrop" | "onCancel">) {
  const pressRef = useRef<Press<What> | null>(null);
  const [isPressed, setIsPressed] = useState(false);
  // A click that ends a drag is none, so that a card does not open when it is let go.
  const draggedRef = useRef(false);
  const begin = (what: What, pointerId: number, at: Point) => {
    pressRef.current = { what, pointerId, at, from: at, moves: false };
    setIsPressed(true);
  };
  const move = (at: Point) => {
    const now = pressRef.current;
    if (!now || (!now.moves && wayBetween(at, now.from) < still)) return;
    pressRef.current = { ...now, at, moves: true };
    draggedRef.current = true;
    onMove(now.what, pressRef.current, !now.moves);
  };
  const end = (letGo: Point | null) => {
    if (letGo) move(letGo);
    const last = pressRef.current;
    pressRef.current = null;
    setIsPressed(false);
    if (!last?.moves) return;
    if (letGo) onDrop(last.what, last);
    else onCancel(last.what);
  };
  return { pressRef, isPressed, draggedRef, begin, move, end };
}

// What an event says about the press.
function hearing<What>({ pressRef, move, end }: ReturnType<typeof useOnePress<What>>) {
  return (event: Event) => {
    const now = pressRef.current;
    if (!now) return;
    if (event instanceof PointerEvent) {
      if (event.pointerId !== now.pointerId) return;
      if (event.type === "pointerup") end(pointOf(event));
      // A move without the button means that nobody told of its end.
      else if (event.type === "pointermove" && event.buttons % 2 === 1) move(pointOf(event));
      else end(null);
    } else if (event instanceof KeyboardEvent) {
      if (event.key !== "Escape" || !now.moves) return;
      event.preventDefault();
      event.stopPropagation();
      end(null);
    } else if (event.type === "scroll") {
      // The ground moved under a pointer that stands still.
      if (now.moves) move(now.at);
    } else if (event.target === window) end(null);
  };
}

/** Dragging with the pointer. A press that does not move stays a click, and Escape gives a drag up. */
export function usePress<What>({ canDrag = true, find, ...dragging }: Dragging<What>) {
  const one = useOnePress(dragging);
  const { pressRef, isPressed, draggedRef, begin, end } = one;
  useWindow(isPressed && canDrag, hearing(one), () => end(null));
  return {
    onPointerDown: (event: PointerDown<HTMLElement>) => {
      const { pointerId } = event;
      // Another finger, or another button of the same mouse, is not heard until this press is over.
      if (pressRef.current && (pressRef.current.pointerId !== pointerId || event.button !== 0))
        return;
      end(null);
      draggedRef.current = false;
      // On a Mac, ctrl and a click open a menu, and the end of that press never arrives.
      const what = canDrag && event.button === 0 && !event.ctrlKey ? find(event) : null;
      if (what === null) return;
      begin(what, pointerId, pointOf(event));
      // At once, because a quick hand has left it with the first move. It is the very thing that was
      // pressed, so that a click still reaches it.
      (event.target as Element).setPointerCapture(pointerId);
    },
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      // A click with the keyboard has no count.
      if (draggedRef.current && event.detail > 0) {
        event.preventDefault();
        event.stopPropagation();
      }
      draggedRef.current = pressRef.current?.moves ?? false;
    },
  };
}
