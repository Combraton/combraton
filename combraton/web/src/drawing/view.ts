// Which part of a drawing is on the screen, and how large. Nothing here knows the page.
import type { Box, Point } from "./geometry.ts";
import type { Covered } from "./stage.tsx";

/** A width and a height in pixels. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** What is seen: how large, and which point of the drawing stands in the middle of the free ground. */
export interface View extends Point {
  readonly scale: number;
}

/** Smaller than this the words cannot be read, so a drawing never opens smaller by itself. */
export const readable = 0.85;
const smallest = 0.3;
const largest = 1.6;
const largestFitted = 1.12;

const between = (low: number, value: number, high: number) =>
  Math.max(low, Math.min(value, Math.max(low, high)));

/** The ground that nothing covers: not the strip, the bar or the list at the left. */
export const freeGround = (screen: Size, covered: Covered): Size => ({
  width: Math.max(1, screen.width - covered.left - 32),
  height: Math.max(1, screen.height - covered.top - covered.bottom - 20),
});

// The middle of what is seen along one side. What does not fit shows the part that matters: its
// middle, or its beginning when even that part does not fit.
function middleOf(length: number, seen: number, [from, to]: readonly [number, number]): number {
  if (length <= seen) return length / 2;
  const wanted = Math.min((from + to) / 2, from + seen / 2);
  return between(seen / 2, wanted, length - seen / 2);
}

/**
 * The whole drawing in the middle of the free ground, but never smaller than `least`. Where it does
 * not fit, `follow` is the card to show.
 */
export function fitted(drawing: Size, free: Size, least: number, follow: Box | null): View {
  const whole = Math.min(free.width / drawing.width, free.height / drawing.height);
  const scale = between(least, whole, largestFitted);
  const { width } = drawing;
  const { left, right, top, bottom } = follow ?? { left: 0, right: width, top: 0, bottom: 0 };
  const middle = follow ? null : width / 2;
  return {
    scale,
    x: middleOf(width, free.width / scale, [middle ?? left, middle ?? right]),
    y: middleOf(drawing.height, free.height / scale, [top, bottom]),
  };
}

/** The whole drawing, however small that makes it. */
export const wholeFitted = (drawing: Size, free: Size): View =>
  fitted(drawing, free, smallest, null);

/** Larger or smaller around one point of the drawing, which stays where it is on the screen. */
export function zoomed(view: View, by: number, around: Point): View {
  const scale = between(smallest, view.scale * by, largest);
  const part = view.scale / scale;
  return {
    scale,
    x: around.x + (view.x - around.x) * part,
    y: around.y + (view.y - around.y) * part,
  };
}
