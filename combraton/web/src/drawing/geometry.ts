// Where the arrows and loops of a drawing run, from the places of its cards.
import type { Loop, Workflow } from "@combraton/drawing";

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
const centre = (box: Box) => (box.top + box.bottom) / 2;

/** A line with the point on it where its words stand. */
export interface Line {
  readonly path: string;
  readonly words: Point;
  /** Only where the line does not run down, so that it can be seen which way it goes. */
  readonly head?: string;
}

type Curve = readonly [Point, Point, Point, Point];

function pointOn([a, b, c, d]: Curve, part: number): Point {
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

const written = ({ x, y }: Point) => `${Math.round(x)} ${Math.round(y)}`;
const bent = ([, b, c, d]: Curve) => `C ${written(b)}, ${written(c)}, ${written(d)}`;

// How near a line may come to a card that it has nothing to do with.
const air = 6;
const isUnder = ({ x, y }: Point, { left, right, top, bottom }: Box) =>
  x > left - air && x < right + air && y > top - air && y < bottom + air;

const parts = Array.from({ length: 19 }, (_, index) => (index + 1) / 20);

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
  const curve = falling(start, end);
  const others = all.filter((box) => box !== from && box !== to);
  const free = !others.some((box) => parts.some((part) => isUnder(pointOn(curve, part), box)));
  // Also a high card that stands beside the first one and reaches down beyond it.
  const between = others.filter(({ top, bottom }) => bottom > start.y && top < end.y);
  if (free || between.length === 0) {
    return { path: `M ${written(start)} ${bent(curve)}`, words: pointOn(curve, 0.5) };
  }
  return around(start, end, between);
}

// How far below a card, or above the next one, a line has come to the side of the cards between.
const turn = 24;

function around(start: Point, end: Point, between: readonly Box[]): Line {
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
    path: `M ${written(start)} ${bent(out)} V ${Math.round(bottom)} ${bent(back)}`,
    words: pointOn(out, 0.5),
  };
}

/** The line of a loop with its head, and which way it swings out. */
export interface LoopLine extends Line {
  readonly loop: Loop;
  readonly head: string;
  readonly side: "left" | "right";
}

const share = (one: Box, other: Box) => one.top < other.bottom && one.bottom > other.top;
const isBeside = (box: Box, side: "left" | "right", all: readonly Box[]) =>
  all.some(
    (other) =>
      share(box, other) && (side === "right" ? other.left >= box.right : other.right <= box.left),
  );

// How far a loop swings out past the cards beside it, and how much farther the next one does.
const swing = 43;
const farther = 26;

/**
 * The line of a loop: out at the side where no card stands, and back into the step it returns to.
 * `lane` is 0 for the innermost of the loops that go back to the same step.
 */
export function loopLineOf(
  loop: Loop,
  places: ReadonlyMap<string, Box>,
  lane: number,
): LoopLine | null {
  const [from, to] = [places.get(loop.from), places.get(loop.backTo)];
  if (!from || !to) return null;
  const all = [...places.values()];
  const taken = (side: "left" | "right") => isBeside(from, side, all) || isBeside(to, side, all);
  const side = taken("right") && !taken("left") ? "left" : "right";
  const sign = side === "right" ? 1 : -1;
  const edge = (box: Box) => (side === "right" ? box.right : box.left);
  // A person can also have put the one that sends back above the other.
  const [top, bottom] = [Math.min(from.top, to.top), Math.max(from.bottom, to.bottom)];
  const beside = all.filter((box) => box.top < bottom && box.bottom > top);
  const start = { x: edge(from), y: centre(from) };
  const end = { x: edge(to) + 8 * sign, y: centre(to) };
  const outermost = Math.max(...beside.map((box) => (edge(box) - start.x) * sign));
  const reach = outermost + swing + lane * farther;
  // A curve reaches three quarters of the way to the points that pull it.
  const far = (start.x + sign * reach - (start.x + end.x - 8 * sign) / 8) / 0.75;
  const curve: Curve = [start, { x: far, y: start.y }, { x: far, y: end.y }, end];
  const outside = Math.max(...parts.map((part) => (pointOn(curve, part).x - start.x) * sign));
  const point = (out: number, up: number) => `${edge(to) + out * sign} ${end.y + up}`;
  return {
    loop,
    side,
    path: `M ${written(start)} ${bent(curve)}`,
    head: `M ${point(14, -5)} L ${point(7, 0)} L ${point(14, 5)}`,
    words: { x: start.x + sign * Math.max(reach + 14, outside + 8), y: (start.y + end.y) / 2 },
  };
}

/** Loops that go back to the same step lie side by side. The shortest is innermost. */
export function loopLanes({ steps, loops }: Workflow): ReadonlyMap<Loop, number> {
  const place = (id: string) => steps.findIndex((step) => step.id === id);
  const long = (loop: Loop) => place(loop.from) - place(loop.backTo);
  return new Map(
    loops.map((loop) => {
      const same = loops.filter(({ backTo }) => backTo === loop.backTo);
      return [loop, same.toSorted((one, other) => long(one) - long(other)).indexOf(loop)];
    }),
  );
}
