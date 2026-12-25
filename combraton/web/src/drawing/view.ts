// Which part of a drawing is on the screen, and how large. Nothing here knows the page.
import type { Point } from "./geometry.ts";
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
const smallest = 0.3;
const largest = 1.6;
const largestFitted = 1.12;

const between = (low: number, value: number, high: number) =>
  Math.max(low, Math.min(value, Math.max(low, high)));

/** The ground that neither the strip nor the bar covers. */
export const freeGround = (screen: Size, covered: Covered): Size => ({
  width: Math.max(1, screen.width - 32),
  height: Math.max(1, screen.height - covered.top - covered.bottom - 20),
});

// The middle of what is seen along one side. What does not fit starts at its beginning, or shows
// the point that matters.
function middleOf(length: number, seen: number, wanted: number | null): number {
  if (length <= seen) return length / 2;
  return between(seen / 2, wanted ?? 0, length - seen / 2);
}

/**
 * The whole drawing in the middle of the free ground, but never smaller than `least`. Where it does
 * not fit, `follow` is the point to show.
 */
export function fitted(drawing: Size, free: Size, least: number, follow: Point | null): View {
  const whole = Math.min(free.width / drawing.width, free.height / drawing.height);
  const scale = between(least, whole, largestFitted);
  return {
    scale,
    x: middleOf(drawing.width, free.width / scale, follow?.x ?? drawing.width / 2),
    y: middleOf(drawing.height, free.height / scale, follow?.y ?? null),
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
