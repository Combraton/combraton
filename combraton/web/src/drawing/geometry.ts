// Where the arrows and loops of a drawing run, from the places of its cards.
import type { Loop, Workflow } from "@combraton/drawing";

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
const isUnder = ({ x, y }: Point, { left, right, top, bottom }: Box, near = air) =>
  x > left - near && x < right + near && y > top - near && y < bottom + near;

const parts = Array.from({ length: 19 }, (_, index) => (index + 1) / 20);

/** The arrow between two cards. It goes around the cards that stand in its way. */
export function arrowOf(from: Box, to: Box, all: readonly Box[]): Line {
  const start = { x: middle(from), y: from.bottom };
  const end = { x: middle(to), y: to.top };
  const others = all.filter((box) => box !== from && box !== to);
  const way = wayTo(start, end, others);
  // Beside a higher card the way can cut its corner. Then it first goes down below the whole row.
  const row = others.filter(({ top, bottom }) => top < start.y && bottom > start.y);
  const low = { x: start.x, y: Math.max(start.y, ...row.map(({ bottom }) => bottom)) };
  const { path, words } = way.isClear ? way : wayTo(low, end, others);
  const down = way.isClear || low.y === start.y ? "" : ` V ${Math.round(low.y)}`;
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

// How far below its row a line runs that cannot leave a card at the side, and how round it turns.
const below = 13;
const round = 10;

// Around the outside, where the curve would run behind a card. A card with another one beside it is
// left and reached from below, in the room between two rows.
function loopAround(
  from: Box,
  to: Box,
  all: readonly Box[],
  { sign, x }: { readonly sign: number; readonly x: number },
): Pick<LoopLine, "path" | "head"> {
  const side = sign > 0 ? "right" : "left";
  const at = (box: Box) => {
    const edge = box[side];
    if (!isBeside(box, side, all)) return { edge, inner: null, y: centre(box) };
    const row = all.filter((other) => share(box, other)).map(({ bottom }) => bottom);
    return { edge, inner: edge - sign * 24, y: Math.max(...row) + below };
  };
  const [out, back] = [at(from), at(to)];
  const start =
    out.inner === null
      ? `M ${written({ x: out.edge, y: out.y })}`
      : `M ${out.inner} ${from.bottom} V ${out.y - round} Q ${out.inner} ${out.y}, ${out.inner + sign * round} ${out.y}`;
  const up = `H ${x - sign * round} Q ${x} ${out.y}, ${x} ${out.y - round} V ${back.y + round} Q ${x} ${back.y}, ${x - sign * round} ${back.y}`;
  if (back.inner === null) {
    const tip = back.edge + 7 * sign;
    const [wing, y] = [tip + 7 * sign, back.y];
    return {
      path: `${start} ${up} H ${tip + sign}`,
      head: `M ${wing} ${y - 5} L ${tip} ${y} L ${wing} ${y + 5}`,
    };
  }
  const [tip, end] = [back.inner, to.bottom + 3];
  return {
    path: `${start} ${up} H ${tip + sign * round} Q ${tip} ${back.y}, ${tip} ${back.y - round} V ${end}`,
    head: `M ${tip - 5} ${end + 6} L ${tip} ${end} L ${tip + 5} ${end + 6}`,
  };
}

/**
 * The line of a loop: out at the side where no card stands, and back into the step it returns to.
 * `lane` is 0 for the innermost of the loops that go back to the same step.
 */
export function loopLineOf(
  loop: Loop,
  places: ReadonlyMap<string, Box>,
  lane: number,
  /** Where it has to swing out. Without it, where no card stands. */
  wanted?: "left" | "right",
): LoopLine | null {
  const [from, to] = [places.get(loop.from), places.get(loop.backTo)];
  if (!from || !to) return null;
  const all = [...places.values()];
  const taken = (side: "left" | "right") => isBeside(from, side, all) || isBeside(to, side, all);
  const side = wanted ?? (taken("right") && !taken("left") ? "left" : "right");
  const sign = side === "right" ? 1 : -1;
  const edge = (box: Box) => (side === "right" ? box.right : box.left);
  const beside = all.filter((box) => box.top < from.bottom && box.bottom > to.top);
  const start = { x: edge(from), y: centre(from) };
  const end = { x: edge(to) + 8 * sign, y: centre(to) };
  const outermost = Math.max(...beside.map((box) => (edge(box) - start.x) * sign));
  const reach = outermost + swing + lane * farther;
  // A curve reaches three quarters of the way to the points that pull it.
  const far = start.x + (sign * reach) / 0.75;
  const point = (out: number, up: number) => `${edge(to) + out * sign} ${end.y + up}`;
  const words = { x: start.x + sign * (reach + 14), y: (start.y + end.y) / 2 };
  const curve: Curve = [start, { x: far, y: start.y }, { x: far, y: end.y }, end];
  const others = all.filter((box) => box !== from && box !== to);
  if (others.some((box) => parts.some((part) => isUnder(pointOn(curve, part), box, 0)))) {
    return { loop, side, words, ...loopAround(from, to, all, { sign, x: start.x + sign * reach }) };
  }
  return {
    loop,
    side,
    path: `M ${written(start)} C ${written({ x: far, y: start.y })}, ${written({ x: far, y: end.y })}, ${written(end)}`,
    head: `M ${point(14, -5)} L ${point(7, 0)} L ${point(14, 5)}`,
    words,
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
