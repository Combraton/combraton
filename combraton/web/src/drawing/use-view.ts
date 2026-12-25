import { type RefObject, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { Box, Point } from "./geometry.ts";
import type { Covered } from "./stage.tsx";
import { useDrag, useSize, useWheel } from "./use-ground.ts";
import { fitted, freeGround, readable, type Size, type View, wholeFitted, zoomed } from "./view.ts";

// So much empty ground lies around a drawing, so that it can be moved out of the way.
const emptyAround = ({ width, height }: Size) => ({
  x: Math.round(width * 0.6),
  y: Math.round(height * 0.6),
});

/** What a drawing shows, and which part of it matters now. */
interface Shown {
  readonly drawing: Size;
  readonly covered: Covered;
  /** The card to show where the drawing does not fit. */
  readonly follow: Box | null;
  /** What each step asks the person now. A note that they write on its card answers it. */
  readonly asked: ReadonlyMap<string, string>;
}

/**
 * What of the drawing is on the screen. It is fitted by itself until the person moves or zooms it,
 * and again after "Fit". The ground is an ordinary place that scrolls, so that touch, the keyboard
 * and a screen reader reach every card; dragging moves it too.
 */
export function useView(ground: RefObject<HTMLElement | null>, shown: Shown) {
  const { drawing, covered, follow, asked } = shown;
  const screen = useSize(ground);
  const free = freeGround(screen, covered);
  const { chosen, turn, choose, write, scroll, settle } = useChosen(asked);
  const view =
    chosen === null
      ? fitted(drawing, free, readable, follow)
      : chosen === "whole"
        ? wholeFitted(drawing, free)
        : chosen;
  const around = emptyAround(screen);
  // The middle of the free ground, from the corner of the ground.
  const seen = { x: screen.width / 2, y: covered.top + free.height / 2 };
  const from = { x: around.x - seen.x, y: around.y - seen.y };
  const movedSince = usePlaced(ground, { ...view, turn }, screen, from, settle);

  // Where the ground really stands now: the person may have scrolled it since.
  const now = (): View => {
    const { scrollLeft = 0, scrollTop = 0 } = ground.current ?? {};
    const { scale } = view;
    return { scale, x: (scrollLeft - from.x) / scale, y: (scrollTop - from.y) / scale };
  };
  const zoom = (by: number, at: Point = seen) => {
    const before = now();
    const point = {
      x: before.x + (at.x - seen.x) / before.scale,
      y: before.y + (at.y - seen.y) / before.scale,
    };
    choose(zoomed(before, by, point));
  };
  const scrolled = () => {
    const isMoved = movedSince();
    if (isMoved !== null) scroll(isMoved ? now() : null);
  };
  useWheel(ground, zoom, scrolled, settle);
  const fit = () => choose("whole");
  const show = ({ left, right, top, bottom }: Box) =>
    choose({
      scale: Math.max(view.scale, readable),
      x: (left + right) / 2,
      y: (top + bottom) / 2,
    });
  const holdStill = (stepId: string) => write(stepId, now());
  return { view, screen, around, zoom, fit, show, holdStill, drag: useDrag(ground) };
}

// A note that the person writes on a card, what it answers, and what they saw when they began.
interface Writing {
  readonly stepId: string;
  readonly asked: string | undefined;
  readonly at: View;
}

// What the person has chosen to see. "whole" is what they asked for with Fit, and `null` is how a
// drawing opens.
function useChosen(asked: Shown["asked"]) {
  const [picked, setPicked] = useState<View | "whole" | null>(null);
  // While a note is written nothing moves under the hand. After the answer it goes on as before.
  const [writing, setWriting] = useState<Writing | null>(null);
  // Counts what they chose. The same place chosen again puts the ground there again.
  const [turn, setTurn] = useState(0);
  // Where they have scrolled to, until the ground stands still. Then it is chosen.
  const scrolledTo = useRef<View | null>(null);
  const isWriting = writing !== null && asked.get(writing.stepId) === writing.asked;
  const chosen = isWriting ? writing.at : picked;
  const choose = (next: View | "whole") => {
    scrolledTo.current = null;
    setPicked(next);
    setWriting(null);
    setTurn((now) => now + 1);
  };
  return {
    chosen,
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
