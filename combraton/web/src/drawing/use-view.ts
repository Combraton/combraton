import { type RefObject, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { Box, Point } from "./geometry.ts";
import type { Covered } from "./stage.tsx";
import { useDrag, useSize, useWheel } from "./use-ground.ts";
import {
  aroundOf,
  besideZoom,
  coveredFor,
  fitted,
  freeGround,
  partSeen,
  readable,
  type Size,
  type View,
  wholeFitted,
  zoomColumn,
  zoomed,
} from "./view.ts";

/** What a drawing shows, and which part of it matters now. */
interface Shown {
  /** `origin` is the middle of its first row. */
  readonly drawing: Size & { readonly origin: Point };
  readonly covered: Covered;
  /** How large the person has made the text: 2 for twice the usual size. */
  readonly text: number;
  /** The card to show where the drawing does not fit. */
  readonly follow: Box | null;
  /** What each step asks the person now. A note that they write on its card answers it. */
  readonly asked: ReadonlyMap<string, string>;
}

// "whole" is what the person asked for with Fit, and `null` is how a drawing opens. A view says which
// point stands in the upper left corner of the ground, from the middle of the first row. So nothing
// moves when the strip grows, a panel opens, or a card past an edge makes the drawing larger.
type Chosen = (View & { readonly heldAt?: number }) | "whole" | null;

// `heldAt` is how wide the ground was when a card was taken in the hand. The person chose no view
// then, so in another width the drawing is fitted again, and a panel cuts off none of it.
const isLetGo = (chosen: Chosen, { width }: Size): boolean =>
  chosen !== null && chosen !== "whole" && chosen.heldAt !== undefined && chosen.heldAt !== width;

function viewOf(chosen: Chosen, { drawing, follow }: Shown, free: Size): View {
  if (chosen === null) return fitted(drawing, free, readable, follow);
  if (chosen === "whole") return wholeFitted(drawing, free);
  return { ...chosen, x: chosen.x + drawing.origin.x, y: chosen.y + drawing.origin.y };
}

// The ground that the strip, the bar, the list and the zoom buttons leave. In its middle stands the
// point of the view until the person chooses one.
function freeOf({ drawing, covered, text }: Shown, screen: Size) {
  const zoom = { width: zoomColumn.width * text, height: zoomColumn.height * text };
  const all = besideZoom(drawing, screen, coveredFor(drawing, screen, covered), zoom);
  const { left, right = 0, top } = all;
  const free = freeGround(screen, all);
  const middle = { x: (left + screen.width - right) / 2, y: top + free.height / 2 };
  return { free, middle, right };
}

// The room and the size of the drawing as they are without the line over a large one. Whether that
// line comes is asked of these.
function bareRoom(chosen: Chosen, shown: Shown, { width }: Size) {
  const { bare } = shown.covered;
  const without = { ...shown, covered: bare ?? shown.covered };
  const screen = { width, height: bare?.height ?? 0 };
  const { free, middle } = freeOf(without, screen);
  const { scale } = viewOf(chosen, without, free);
  const opens = viewOf(chosen === "whole" ? chosen : null, without, free);
  const { left, top, bottom } = without.covered;
  return {
    free,
    scale,
    /** All that nothing covers, up to its edges. */
    room: { width: screen.width - left, height: screen.height - top - bottom },
    /** What is seen as it opens. The line asks this also after a scroll, and stays under the hand. */
    opens: scale < opens.scale ? null : partSeen(opens, middle, screen, without.covered),
  };
}

// The view that has the middle of a box `at` this point of the screen.
const centred = ({ left, right, top, bottom }: Box, at: Point, scale: number, origin: Point) => ({
  scale,
  x: (left + right) / 2 - origin.x - at.x / scale,
  y: (top + bottom) / 2 - origin.y - at.y / scale,
});

/**
 * What of the drawing is on the screen. It is fitted by itself until the person moves or zooms it,
 * and again after "Fit". The ground is an ordinary place that scrolls, so that touch, the keyboard
 * and a screen reader reach every card; dragging moves it too.
 */
export function useView(ground: RefObject<HTMLElement | null>, shown: Shown) {
  const { drawing, asked } = shown;
  const screen = useSize(ground);
  const { free, middle, right } = freeOf(shown, screen);
  const { isWriting, turn, choose, write, scroll, settle, ...person } = useChosen(asked);
  const chosen = isLetGo(person.chosen, screen) ? null : person.chosen;
  const view = viewOf(chosen, shown, free);
  const isChosen = chosen !== null && chosen !== "whole";
  const seen = isChosen ? { x: 0, y: 0 } : middle;
  const around = aroundOf(view, drawing, screen, seen);
  const from = { x: around.left - seen.x, y: around.top - seen.y };
  const movedSince = usePlaced(ground, { ...view, turn }, screen, from, settle);

  // Where the ground really stands now: the person may have scrolled it since.
  const now = (): View => {
    const { scrollLeft = 0, scrollTop = 0 } = ground.current ?? {};
    const { scale } = view;
    const { x, y } = drawing.origin;
    const [left, top] = [scrollLeft - around.left, scrollTop - around.top];
    return { scale, x: left / scale - x, y: top / scale - y };
  };
  const zoom = (by: number, at: Point = middle) => {
    const { scale, ...from } = now();
    choose(zoomed({ scale, ...from }, by, { x: from.x + at.x / scale, y: from.y + at.y / scale }));
  };
  const scrolled = () => {
    const isMoved = movedSince();
    if (isMoved !== null) scroll(isMoved ? now() : null);
  };
  useWheel(ground, zoom, scrolled, settle);
  return {
    view,
    screen,
    bare: bareRoom(chosen, shown, screen),
    /** How wide a column at the right belongs to the zoom buttons. */
    right,
    around,
    zoom,
    fit: () => choose("whole"),
    /** Puts a box in the middle of what is free, at a size that can be read. */
    show: (box: Box) =>
      choose(centred(box, middle, Math.max(view.scale, readable), drawing.origin)),
    /** As the drawing opens. */
    open: () => choose(null),
    /** Nothing is fitted by itself any more: the person has the drawing under the pointer. */
    hold: () => (isChosen && !isWriting ? settle() : choose({ ...now(), heldAt: screen.width })),
    holdStill: (stepId: string) => write(stepId, now()),
    drag: useDrag(ground),
  };
}

// A note that the person writes on a card, what it answers, and what they saw when they began.
interface Writing {
  readonly stepId: string;
  readonly asked: string | undefined;
  readonly at: View;
}

// What the person has chosen to see.
function useChosen(asked: Shown["asked"]) {
  const [picked, setPicked] = useState<Chosen>(null);
  // While a note is written nothing moves under the hand. After the answer it goes on as before.
  const [writing, setWriting] = useState<Writing | null>(null);
  // Counts what they chose. The same place chosen again puts the ground there again.
  const [turn, setTurn] = useState(0);
  // Where they have scrolled to, until the ground stands still. Then it is chosen.
  const scrolledTo = useRef<View | null>(null);
  const isWriting = writing !== null && asked.get(writing.stepId) === writing.asked;
  const chosen = isWriting ? writing.at : picked;
  const choose = (next: Chosen) => {
    scrolledTo.current = null;
    setPicked(next);
    setWriting(null);
    setTurn((now) => now + 1);
  };
  return {
    chosen,
    /** What is seen holds only until the note is sent. */
    isWriting,
    turn,
    choose,
    write: (stepId: string, at: View) => {
      const isFree = chosen === null || chosen === "whole";
      if (isFree) setWriting({ stepId, asked: asked.get(stepId), at });
    },
    scroll: (to: View | null) => {
      scrolledTo.current = to;
    },
    settle: () => {
      const at = scrolledTo.current;
      if (!at) return;
      choose(at);
      // The field may have come into sight by itself, which is no choice.
      if (isWriting) {
        setPicked(picked);
        setWriting({ ...writing, at });
      }
    },
  };
}

// Scrolls the ground to where the view is, before it is painted. It answers whether the person has
// moved it since, and `null` while the ground has a new size that is not measured yet: then the
// browser may have moved it.
function usePlaced(
  ground: RefObject<HTMLElement | null>,
  { x, y, scale, turn }: View & { readonly turn: number },
  { width, height }: Size,
  from: Point,
  settle: () => void,
) {
  const stands = useRef({ left: 0, top: 0 });
  // The person was still scrolling when something changed: their place comes first.
  const stayWithThem = useEffectEvent(settle);
  const [left, top] = [from.x + x * scale, from.y + y * scale];
  // Another size or zoom counts too: a ground that was too small could not be scrolled that far.
  const goal = useMemo(
    () => ({ left, top, seenAt: `${width} ${height} ${scale} ${turn}` }),
    [left, top, width, height, scale, turn],
  );
  useLayoutEffect(() => {
    const element = ground.current;
    if (!element) return;
    element.scrollTo({ left: goal.left, top: goal.top, behavior: "instant" });
    stands.current = { left: element.scrollLeft, top: element.scrollTop };
    stayWithThem();
  }, [ground, goal]);
  return (): boolean | null => {
    const element = ground.current;
    if (element?.clientWidth !== width || element.clientHeight !== height) return null;
    const { left: wasLeft, top: wasTop } = stands.current;
    return Math.abs(element.scrollLeft - wasLeft) + Math.abs(element.scrollTop - wasTop) > 3;
  };
}
