// The places that a person gave to cards by moving them. Nothing here knows the screen.
import type { Workflow } from "@combraton/drawing";

import { type Box, cardWidth, type Point, usualHeight } from "./geometry.ts";

/**
 * Where a person put a card: so far from its own place in the rows. A `free` card was dropped on the
 * empty ground and has no place in the rows, so it is so far from the middle of the first row.
 */
export interface Place extends Point {
  readonly free?: true;
  /** It was let go in a run, where a card that asks something is higher than usual. */
  readonly inRun?: true;
}

/** The cards that were moved, by the id of their step. */
export type Places = ReadonlyMap<string, Place>;

/** No card was moved. */
export const nowhere: Places = new Map();

/** The places on a drawing whose text is `by` times as large. They are kept for the usual size. */
export const scaled = (places: Places, by: number): Places =>
  by === 1
    ? places
    : new Map(
        [...places].map(([id, place]) => [id, { ...place, x: place.x * by, y: place.y * by }]),
      );

const start: Point = { x: 0, y: 0 };

/** The place of a card whose left upper corner is put to `corner`. `rows` are the places it moves from. */
export function placeAt(
  corner: Point,
  stepId: string,
  { rows, places }: { readonly rows: ReadonlyMap<string, Box>; readonly places: Places },
  isRun = false,
): Place {
  const own = rows.get(stepId);
  const isFree = places.get(stepId)?.free || !own;
  const from = isFree ? start : { x: own.left, y: own.top };
  return {
    x: Math.round(corner.x - from.x),
    y: Math.round(corner.y - from.y),
    ...(isFree ? { free: true } : {}),
    ...(isRun ? { inRun: true } : {}),
  };
}

// No card lies further than this from the rows, so that a drawing keeps a size that can be seen.
const farthest = 2000;

/**
 * The places, none of them further from the rows than the rows are wide or high, or than 2,000 px.
 * `rows` are the places in the rows, for text that is `text` times as large as usual.
 */
export function within(places: Places, rows: ReadonlyMap<string, Box>, text: number): Places {
  const boxes = rows.size > 0 ? [...rows.values()] : [{ left: 0, top: 0, right: 0, bottom: 0 }];
  const left = Math.min(...boxes.map((box) => box.left));
  const right = Math.max(...boxes.map((box) => box.right));
  const top = Math.min(...boxes.map((box) => box.top));
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  const wide = Math.max(farthest * text, right - left);
  const high = Math.max(farthest * text, bottom - top);
  let changed = false;
  const next = new Map<string, Place>();
  for (const [id, place] of places) {
    const usual = { left: 0, top: 0, right: cardWidth * text, bottom: usualHeight * text };
    const own = (place.free ? undefined : rows.get(id)) ?? usual;
    const x = Math.max(left - wide - own.right, Math.min(place.x, right + wide - own.left));
    const y = Math.max(top - high - own.bottom, Math.min(place.y, bottom + high - own.top));
    const isNear = x === place.x && y === place.y;
    changed ||= !isNear;
    next.set(id, isNear ? place : { ...place, x, y });
  }
  return changed ? next : places;
}

/** Whether two drawings have the same steps, so that only their arrows or words can differ. */
export const sameSteps = (one: Workflow, other: Workflow): boolean =>
  one.steps.length === other.steps.length &&
  one.steps.every(({ id }) => other.steps.some((step) => step.id === id));

/**
 * The places after the rows changed under the moved cards, such that each stays where it is. An arrow
 * that is drawn to a card gives it another row, and it must not jump there.
 */
export function stayed(
  places: Places,
  before: ReadonlyMap<string, Box>,
  after: ReadonlyMap<string, Box>,
): Places {
  let changed = false;
  const next = new Map<string, Place>();
  for (const [id, place] of places) {
    const [was, is] = [before.get(id), after.get(id)];
    const by = place.free || !was || !is ? start : { x: was.left - is.left, y: was.top - is.top };
    changed ||= by.x !== 0 || by.y !== 0;
    next.set(
      id,
      by.x === 0 && by.y === 0 ? place : { ...place, x: place.x + by.x, y: place.y + by.y },
    );
  }
  return changed ? next : places;
}

// So much air is between a card and the one that is put below it.
const gap = 40;

/**
 * The places after a step was added behind `afterId`. Behind a moved card it stands below that card,
 * and what stands free below the two makes room.
 */
export function withAdded(
  places: Places,
  added: { readonly stepId: string; readonly afterId: string | undefined; readonly height: number },
  /** The free cards that wait for the new one, however far away. */
  later: ReadonlySet<string>,
): Places {
  const next = new Map(places);
  // The id can be that of a step that was moved and removed.
  next.delete(added.stepId);
  const before = added.afterId === undefined ? undefined : places.get(added.afterId);
  if (!before) return next;
  if (!before.free) return next.set(added.stepId, before);
  const down = added.height + gap;
  for (const [id, place] of next) {
    if (later.has(id) && place.free) next.set(id, { ...place, y: place.y + down });
  }
  return next.set(added.stepId, { ...before, y: before.y + down });
}
