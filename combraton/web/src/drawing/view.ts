// Which part of a drawing is on the screen, and how large. Nothing here knows the page.
import type { Box, Point } from "./geometry.ts";
import type { Covered } from "./stage.tsx";

/** A width and a height in pixels. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** What is seen: how large, and which point of the drawing stands at one place of the screen. */
export interface View extends Point {
  readonly scale: number;
}

/** Smaller than this the words cannot be read, so a drawing never opens smaller by itself. */
export const readable = 0.85;
/** The zoom buttons end here. Fit goes on, because it shows every card. */
export const smallest = 0.3;
const largest = 1.6;
const largestFitted = 1.12;

const between = (low: number, value: number, high: number) =>
  Math.max(low, Math.min(value, Math.max(low, high)));

/** The ground that nothing covers: not the strip, the bar, the list at the left or the zoom buttons. */
export const freeGround = (screen: Size, { left, right = 0, top, bottom }: Covered): Size => ({
  width: Math.max(1, screen.width - left - right - 32),
  height: Math.max(1, screen.height - top - bottom - 20),
});

/** The part of a drawing that nothing covers, when the point of the view stands `at` this place of the screen. */
export function partSeen({ x, y, scale }: View, at: Point, screen: Size, covered: Covered): Box {
  return {
    left: x - (at.x - covered.left) / scale,
    right: x + (screen.width - at.x) / scale,
    top: y - (at.y - covered.top) / scale,
    bottom: y + (screen.height - covered.bottom - at.y) / scale,
  };
}

// The middle of what is seen along one side. What does not fit shows the part that matters: its
// middle, or its beginning when even that part does not fit.
function middleOf(length: number, seen: number, [from, to]: readonly [number, number]): number {
  if (length <= seen) return length / 2;
  const wanted = Math.min((from + to) / 2, from + seen / 2);
  return between(seen / 2, wanted, length - seen / 2);
}

/** A drawing to fit. `origin` is the middle of its first row, or that of its whole width without one. */
export type Fitting = Size & { readonly origin?: Point };

/**
 * The whole drawing on the free ground, but never smaller than `least`. The middle of its cards is in
 * the middle, as far as the words beside its loops leave room for that. Where the drawing does not
 * fit, `follow` is the card to show.
 */
export function fitted(drawing: Fitting, free: Size, least: number, follow: Box | null): View {
  const whole = Math.min(free.width / drawing.width, free.height / drawing.height);
  const scale = between(least, whole, largestFitted);
  const { width, origin } = drawing;
  const cards = origin?.x ?? width / 2;
  const { left, right, top, bottom } = follow ?? { left: cards, right: cards, top: 0, bottom: 0 };
  const seen = free.width / scale;
  return {
    scale,
    x:
      width <= seen
        ? between(width - seen / 2, cards, seen / 2)
        : middleOf(width, seen, [left, right]),
    y: middleOf(drawing.height, free.height / scale, [top, bottom]),
  };
}

/** The whole drawing, however small that makes it. */
export const wholeFitted = (drawing: Fitting, free: Size): View => fitted(drawing, free, 0, null);

/**
 * What is covered for this drawing. A column in the corner takes the room beside it only from a
 * drawing that would reach under it.
 */
export function coveredFor(drawing: Fitting, screen: Size, covered: Covered): Covered {
  const { corner } = covered;
  if (!corner) return covered;
  const beside = { ...covered, top: corner.top };
  const { x, scale } = fitted(drawing, freeGround(screen, beside), readable, null);
  const left = (covered.left + screen.width) / 2 - x * scale;
  return left >= corner.right + 12 ? beside : covered;
}

/** The column of the three zoom buttons at the right, with some room around it, for text of the usual size. */
export const zoomColumn: Size = { width: 58, height: 130 };

/**
 * What is covered with the zoom buttons, which stand at the right above the bar. They take a column
 * of their own only from a drawing that would lie under them.
 */
export function besideZoom(drawing: Fitting, screen: Size, covered: Covered, zoom: Size): Covered {
  const free = freeGround(screen, covered);
  // On such a low ground they stand side by side, close to the bar.
  if (screen.height - covered.top - covered.bottom < zoom.height) return covered;
  const { x, y, scale } = fitted(drawing, free, readable, null);
  const right = (covered.left + screen.width) / 2 + (drawing.width - x) * scale;
  const bottom = covered.top + free.height / 2 + (drawing.height - y) * scale;
  const isUnder =
    right > screen.width - zoom.width && bottom > screen.height - covered.bottom - zoom.height;
  return isUnder ? { ...covered, right: zoom.width } : covered;
}

/** Larger or smaller around one point of the drawing, which stays where it is on the screen. */
export function zoomed(view: View, by: number, around: Point): View {
  const scale = between(Math.min(smallest, view.scale), view.scale * by, largest);
  const part = view.scale / scale;
  return {
    scale,
    x: around.x + (view.x - around.x) * part,
    y: around.y + (view.y - around.y) * part,
  };
}

/** The empty ground on each side of a drawing. */
export interface Around {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

// So much empty ground lies around a drawing, so that it can be moved out of the way.
const emptyPart = 0.6;

/**
 * How much ground a drawing needs around it. It is always enough to show `view` just so: the ground
 * then stands still when a card at an edge makes the drawing larger or smaller. `seen` is the place
 * on the screen where the point of the view stands.
 */
export function aroundOf(view: View, drawing: Size, screen: Size, seen: Point): Around {
  const side = (all: number, part: number, at: number, length: number) => {
    const empty = Math.round(all * emptyPart);
    return [
      Math.max(empty, Math.ceil(part - at * view.scale)),
      Math.max(empty, Math.ceil(all - part - (length - at) * view.scale)),
    ] as const;
  };
  const [left, right] = side(screen.width, seen.x, view.x, drawing.width);
  const [top, bottom] = side(screen.height, seen.y, view.y, drawing.height);
  return { left, top, right, bottom };
}
