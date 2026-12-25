import { type RefObject, useLayoutEffect, useMemo, useState } from "react";

import type { Point } from "./geometry.ts";
import type { Covered } from "./stage.tsx";
import { useDrag, useSize, useWheel } from "./use-ground.ts";
import {
  type Around,
  aroundOf,
  fitted,
  freeGround,
  readable,
  type Size,
  type View,
  wholeFitted,
  zoomed,
} from "./view.ts";

const shifted = <Of extends Point>(of: Of, { x, y }: Point, way: 1 | -1): Of => ({
  ...of,
  x: of.x + x * way,
  y: of.y + y * way,
});

const corner: Point = { x: 0, y: 0 };

/** A drawing as it is laid out. `origin` is the middle of its first row. */
type Drawn = Size & { readonly origin: Point };

/** "whole" is what the person asked for with Fit. `null` is how a drawing opens. */
type Chosen = View | "whole" | null;

function viewOf(chosen: Chosen, drawing: Drawn, free: Size, follow: Point | null): View {
  if (chosen === null) return fitted(drawing, free, readable, follow);
  return chosen === "whole" ? wholeFitted(drawing, free) : shifted(chosen, drawing.origin, 1);
}

/**
 * What of the drawing is on the screen. It is fitted by itself until the person moves or zooms it,
 * and again after "Fit". The ground is an ordinary place that scrolls, so that touch, the keyboard
 * and a screen reader reach every card; dragging moves it too.
 */
export function useView(
  ground: RefObject<HTMLElement | null>,
  drawing: Drawn,
  covered: Covered,
  /** The point to show where the drawing does not fit. */
  follow: Point | null,
) {
  const screen = useSize(ground);
  const free = freeGround(screen, covered);
  const [chosen, setChosen] = useState<Chosen>(null);
  const view = viewOf(chosen, drawing, free, follow);
  // Which place of the screen the point of the view is at: the middle of the free ground while it is
  // fitted. What the person chose hangs at the corner, so that nothing moves when the strip grows or a
  // panel opens.
  const isChosen = chosen !== null && chosen !== "whole";
  const middle = { x: screen.width / 2, y: covered.top + free.height / 2 };
  const seen = isChosen ? corner : middle;
  const around = aroundOf(view, drawing, screen, seen);
  const goal = usePlaced(ground, { view, screen, around, seen });

  // The point of the drawing that is at a place of the screen: the person may have scrolled since.
  const pointAt = ({ x, y }: Point): Point => {
    const { scrollLeft = 0, scrollTop = 0 } = ground.current ?? {};
    return {
      x: (scrollLeft + x - around.left) / view.scale,
      y: (scrollTop + y - around.top) / view.scale,
    };
  };
  // Kept from the middle of the first row, so that nothing moves when a card that is put past an edge
  // makes the drawing larger.
  const choose = (next: View) => setChosen(shifted(next, drawing.origin, -1));
  const now = (): View => ({ scale: view.scale, ...pointAt(corner) });
  const keep = () => choose(now());
  const zoom = (by: number, at: Point = middle) => choose(zoomed(now(), by, pointAt(at)));
  // Where the person scrolled to stays, also when a card grows or a panel opens afterwards.
  const wasMoved = ({ scrollLeft, scrollTop }: HTMLElement) =>
    Math.abs(scrollLeft - goal.left) + Math.abs(scrollTop - goal.top) > 3;
  useWheel(ground, zoom, (element) => {
    // A ground that has just become wider is scrolled by the browser, not by the person.
    if (element.clientWidth !== screen.width || element.clientHeight !== screen.height) return;
    if (wasMoved(element)) keep();
  });
  // From now on nothing is fitted by itself: the person has the drawing under the pointer.
  const hold = () => {
    if (!isChosen || (ground.current && wasMoved(ground.current))) keep();
  };
  const fit = () => setChosen("whole");
  const open = () => setChosen(null);
  return { view, screen, around, zoom, fit, open, hold, drag: useDrag(ground, keep) };
}

// Scrolls the ground to where the view is, before it is painted.
function usePlaced(
  ground: RefObject<HTMLElement | null>,
  {
    view: { x, y, scale },
    screen: { width, height },
    around,
    seen,
  }: {
    readonly view: View;
    readonly screen: Size;
    readonly around: Around;
    readonly seen: Point;
  },
) {
  const [left, top] = [around.left - seen.x + x * scale, around.top - seen.y + y * scale];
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
