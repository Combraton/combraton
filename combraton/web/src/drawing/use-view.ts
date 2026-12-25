import { type RefObject, useLayoutEffect, useMemo, useState } from "react";

import type { Point } from "./geometry.ts";
import type { Covered } from "./stage.tsx";
import { useDrag, useSize, useWheel } from "./use-ground.ts";
import { fitted, freeGround, readable, type Size, type View, wholeFitted, zoomed } from "./view.ts";

// So much empty ground lies around a drawing, so that it can be moved out of the way.
const emptyAround = ({ width, height }: Size) => ({
  x: Math.round(width * 0.6),
  y: Math.round(height * 0.6),
});

/**
 * What of the drawing is on the screen. It is fitted by itself until the person moves or zooms it,
 * and again after "Fit". The ground is an ordinary place that scrolls, so that touch, the keyboard
 * and a screen reader reach every card; dragging moves it too.
 */
export function useView(
  ground: RefObject<HTMLElement | null>,
  drawing: Size,
  covered: Covered,
  /** The point to show where the drawing does not fit. */
  follow: Point | null,
) {
  const screen = useSize(ground);
  const free = freeGround(screen, covered);
  // "whole" is what the person asked for with Fit. `null` is how a drawing opens.
  const [chosen, setChosen] = useState<View | "whole" | null>(null);
  const view =
    chosen === null
      ? fitted(drawing, free, readable, follow)
      : chosen === "whole"
        ? wholeFitted(drawing, free)
        : chosen;
  const around = emptyAround(screen);
  // The middle of the free ground, from the corner of the ground.
  const seen = { x: (covered.left + screen.width) / 2, y: covered.top + free.height / 2 };
  const goal = usePlaced(ground, view, screen, { x: around.x - seen.x, y: around.y - seen.y });

  // Where the ground really stands now: the person may have scrolled it since.
  const now = (): View => {
    const { scrollLeft = 0, scrollTop = 0 } = ground.current ?? {};
    return {
      scale: view.scale,
      x: (scrollLeft + seen.x - around.x) / view.scale,
      y: (scrollTop + seen.y - around.y) / view.scale,
    };
  };
  const keep = () => setChosen(now());
  const zoom = (by: number, at: Point = seen) => {
    const before = now();
    const point = {
      x: before.x + (at.x - seen.x) / before.scale,
      y: before.y + (at.y - seen.y) / before.scale,
    };
    setChosen(zoomed(before, by, point));
  };
  // Where the person scrolled to stays, also when a card grows or a panel opens afterwards.
  useWheel(ground, zoom, ({ clientWidth, clientHeight, scrollLeft, scrollTop }) => {
    // A ground that has just become wider is scrolled by the browser, not by the person.
    if (clientWidth !== screen.width || clientHeight !== screen.height) return;
    if (Math.abs(scrollLeft - goal.left) + Math.abs(scrollTop - goal.top) > 3) keep();
  });
  const fit = () => setChosen("whole");
  return { view, screen, around, zoom, fit, keep, drag: useDrag(ground, keep) };
}

// Scrolls the ground to where the view is, before it is painted.
function usePlaced(
  ground: RefObject<HTMLElement | null>,
  { x, y, scale }: View,
  { width, height }: Size,
  from: Point,
) {
  const [left, top] = [from.x + x * scale, from.y + y * scale];
  // Another size or zoom counts too: a ground that was too small could not be scrolled that far.
  const goal = useMemo(
    () => ({ left, top, seenAt: `${width} ${height} ${scale}` }),
    [left, top, width, height, scale],
  );
  useLayoutEffect(() => {
    ground.current?.scrollTo({ left: goal.left, top: goal.top, behavior: "instant" });
  }, [ground, goal]);
  return goal;
}
