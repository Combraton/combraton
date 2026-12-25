// Where the arrows and loops of a drawing run, from the places of its cards.
import type { Workflow } from "@combraton/drawing";

/** How wide every card is with text of the usual size. */
export const cardWidth = 264;
/** How high a card is until it has been measured. */
export const usualHeight = 74;

/** The place of a card inside the drawing, in pixels. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** A point of the drawing, in pixels. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** One arrow, from a step to a step that waits for it. */
export interface Edge {
  readonly from: string;
  readonly to: string;
}

/** An arrow from each step to every step that waits for it. */
export function edgesOf({ steps }: Pick<Workflow, "steps">): readonly Edge[] {
  const ids = new Set(steps.map(({ id }) => id));
  return steps.flatMap(({ id, after }) =>
    after.filter((from) => ids.has(from)).map((from) => ({ from, to: id })),
  );
}

/** The middle of a card from left to right. */
export const middle = (box: Box) => (box.left + box.right) / 2;
/** The middle of a card from top to bottom. */
export const centre = (box: Box) => (box.top + box.bottom) / 2;

/** A line with the point on it where its words stand. */
export interface Line {
  readonly path: string;
  readonly words: Point;
  /** Only where the line does not run down, so that it can be seen which way it goes. */
  readonly head?: string;
}

/** A curve: its start, the two points that pull it, and its end. */
export type Curve = readonly [Point, Point, Point, Point];

/** The point at a part of a curve, from 0 at its start to 1 at its end. */
export function pointOn([a, b, c, d]: Curve, part: number): Point {
  const left = 1 - part;
  const weights = [left ** 3, 3 * left ** 2 * part, 3 * left * part ** 2, part ** 3] as const;
  const at = (axis: "x" | "y") =>
    weights[0] * a[axis] + weights[1] * b[axis] + weights[2] * c[axis] + weights[3] * d[axis];
  return { x: at("x"), y: at("y") };
}

// From one point down to another, leaving and arriving straight.
function falling(start: Point, end: Point): Curve {
  const bend = (end.y - start.y) * 0.55;
  return [start, { x: start.x, y: start.y + bend }, { x: end.x, y: end.y - bend }, end];
}

/** A point as it is written in a path. */
export const written = ({ x, y }: Point) => `${Math.round(x)} ${Math.round(y)}`;
/** A curve as it is written in a path, after its start. */
export const bent = ([, b, c, d]: Curve) => `C ${written(b)}, ${written(c)}, ${written(d)}`;

/** How near a line may come to a card that it has nothing to do with. */
export const air = 6;
/** Whether a point lies under a card, or so `near` to it. */
export const isUnder = ({ x, y }: Point, { left, right, top, bottom }: Box, near = air) =>
  x > left - near && x < right + near && y > top - near && y < bottom + near;

/** Parts of a curve, so close to each other that no corner of a card fits between two of them. */
export const parts = Array.from({ length: 79 }, (_, index) => (index + 1) / 80);

// The head of a line that arrives at a point from the left (1) or from the right (-1).
const headAt = ({ x, y }: Point, way: 1 | -1) =>
  `M ${written({ x: x - 7 * way, y: y - 5 })} L ${written({ x, y })} L ${written({ x: x - 7 * way, y: y + 5 })}`;

// From side to side, where the card that waits does not stand below. Without room between the two,
// the line swings out on the left, because loops swing out on the right.
function sideways(from: Box, to: Box): Line {
  const way = middle(to) >= middle(from) ? 1 : -1;
  const [near, far] = way === 1 ? [from.right, to.left] : [from.left, to.right];
  const hasRoom = (far - near) * way >= 16;
  const below = { x: middle(from), y: from.bottom };
  // Half beside and half below: down from the middle, and into the side.
  if (!hasRoom && centre(to) > from.bottom + 8 && (far - below.x) * way >= 24) {
    const end = { x: far - way, y: centre(to) };
    const curve: Curve = [below, { x: below.x, y: end.y }, { x: below.x, y: end.y }, end];
    return {
      path: `M ${written(below)} ${bent(curve)}`,
      words: pointOn(curve, 0.5),
      head: headAt(end, way),
    };
  }
  const out = Math.min(from.left, to.left) - 56;
  const start = { x: hasRoom ? near : from.left, y: centre(from) };
  const end = { x: (hasRoom ? far : to.left) - (hasRoom ? way : 1), y: centre(to) };
  const [first, second] = hasRoom ? [(near + far) / 2, (near + far) / 2] : [out, out];
  const curve: Curve = [start, { x: first, y: start.y }, { x: second, y: end.y }, end];
  return {
    path: `M ${written(start)} ${bent(curve)}`,
    words: pointOn(curve, 0.5),
    head: headAt(end, hasRoom ? way : 1),
  };
}

/** The arrow between two cards. It goes around the cards that stand in its way. */
export function arrowOf(from: Box, to: Box, all: readonly Box[]): Line {
  if (to.top < from.bottom + 8) return sideways(from, to);
  const start = { x: middle(from), y: from.bottom };
  const end = { x: middle(to), y: to.top };
  const others = all.filter((box) => box !== from && box !== to);
  const way = wayTo(start, end, others);
  // Beside a higher card the way can cut its corner. Then it first goes down below the whole row.
  const row = others.filter(({ top, bottom }) => top < start.y && bottom > start.y);
  const low = { x: start.x, y: Math.max(start.y, ...row.map(({ bottom }) => bottom)) };
  // A card that a person moved can reach down further than the end of the arrow.
  const isStraight = way.isClear || low.y === start.y || low.y + 8 > end.y;
  const { path, words } = isStraight ? way : wayTo(low, end, others);
  const down = isStraight ? "" : ` V ${Math.round(low.y)}`;
  return { path: `M ${written(start)}${down} ${path}`, words };
}

// How far below a card, or above the next one, a line has come to the side of the cards between.
const turn = 24;

// The way between two points, and whether it keeps clear of every card.
function wayTo(start: Point, end: Point, others: readonly Box[]): Line & { isClear: boolean } {
  const isFree = (curve: Curve, near?: number) =>
    !others.some((box) => parts.some((part) => isUnder(pointOn(curve, part), box, near)));
  const curve = falling(start, end);
  // Also a high card that stands beside the first one and reaches down beyond it.
  const between = others.filter(({ top, bottom }) => bottom > start.y && top < end.y);
  if (between.length === 0 || isFree(curve)) {
    return { path: bent(curve), words: pointOn(curve, 0.5), isClear: true };
  }
  const wish = (start.x + end.x) / 2;
  const [side = wish] = between
    .flatMap(({ left, right }) => [left - 13, right + 13])
    .filter((x) => between.every(({ left, right }) => x <= left - air || x >= right + air))
    .toSorted((one, other) => Math.abs(one - wish) - Math.abs(other - wish) || one - other);
  const top = Math.max(start.y + turn, Math.min(...between.map((box) => box.top)));
  const lowest = Math.max(...between.map((box) => box.bottom));
  const bottom = Math.max(top, Math.min(end.y - turn, lowest));
  const out = falling(start, { x: side, y: top });
  const back = falling({ x: side, y: bottom }, end);
  return {
    path: `${bent(out)} V ${Math.round(bottom)} ${bent(back)}`,
    words: pointOn(out, 0.5),
    isClear: isFree(out, 0) && isFree(back, 0),
  };
}
