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

// So close to each other that no corner of a card fits between two of them.
const parts = Array.from({ length: 79 }, (_, index) => (index + 1) / 80);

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
// How far apart two lines run below the same row.
const apart = 5;

// Around the outside, where the curve would run behind a card. A card with another one beside it is
// left and reached from below, in the room between two rows.
function loopAround(
  from: Box,
  to: Box,
  all: readonly Box[],
  { sign, x, lane }: { readonly sign: number; readonly x: number; readonly lane: Lane },
): Pick<LoopLine, "path" | "head"> {
  const side = sign > 0 ? "right" : "left";
  const at = (box: Box) => {
    const edge = box[side];
    const lower = box === from ? lane.below : 0;
    if (!isBeside(box, side, all)) return { edge, inner: null, y: centre(box) + lower * 9 };
    const row = all.filter((other) => share(box, other)).map(({ bottom }) => bottom);
    const y = Math.max(...row) + below + Math.min(lane.out, 2) * apart;
    return { edge, inner: edge - sign * (24 + lower * 2 * apart), y };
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

// How far out a curve must be pulled so that no point of it goes farther than wanted.
function pullFor(start: number, end: number, wanted: number, sign: number): number {
  const pulls = parts.map((part) => {
    const [first, last] = [(1 - part) ** 3, part ** 3];
    return sign * ((wanted - first * start - last * end) / (1 - first - last));
  });
  return sign * Math.min(...pulls);
}

/** Where a loop runs among others: how many lie inside it, and how many leave its card above it. */
export interface Lane {
  readonly out: number;
  readonly below: number;
}

/** The lane of a loop with no other one beside it. */
export const innermost: Lane = { out: 0, below: 0 };

/** The line of a loop: out at the side where no card stands, and back into the step it returns to. */
export function loopLineOf(
  loop: Loop,
  places: ReadonlyMap<string, Box>,
  lane: Lane,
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
  const start = { x: edge(from), y: centre(from) + lane.below * 9 };
  const end = { x: edge(to) + 8 * sign, y: centre(to) };
  const outermost = Math.max(...beside.map((box) => (edge(box) - start.x) * sign));
  const reach = outermost + swing + lane.out * farther;
  const far = pullFor(start.x, edge(to), start.x + sign * reach, sign);
  const point = (out: number, up: number) => `${edge(to) + out * sign} ${end.y + up}`;
  const words = { x: start.x + sign * (reach + 14), y: (start.y + end.y) / 2 };
  const curve: Curve = [start, { x: far, y: start.y }, { x: far, y: end.y }, end];
  // Its own cards too, which it may only touch: it can come back over the one that it leaves.
  const nearTo = (box: Box) => (box === from || box === to ? 0 : air);
  if (all.some((box) => parts.some((part) => isUnder(pointOn(curve, part), box, nearTo(box))))) {
    return {
      loop,
      side,
      words,
      ...loopAround(from, to, all, { sign, x: start.x + sign * reach, lane }),
    };
  }
  return {
    loop,
    side,
    path: `M ${written(start)} C ${written({ x: far, y: start.y })}, ${written({ x: far, y: end.y })}, ${written(end)}`,
    head: `M ${point(14, -5)} L ${point(7, 0)} L ${point(14, 5)}`,
    words,
  };
}

/**
 * Loops that pass by the same steps, and those that meet at one end, lie side by side. The shortest
 * is innermost.
 */
export function loopLanes({ steps, loops }: Workflow): ReadonlyMap<Loop, Lane> {
  const place = (id: string) => steps.findIndex((step) => step.id === id);
  const long = (loop: Loop) => place(loop.from) - place(loop.backTo);
  const lanes = new Map<Loop, Lane>();
  for (const loop of loops.toSorted((one, other) => long(one) - long(other))) {
    const beside = [...lanes].filter(
      ([{ from, backTo }]) =>
        from === loop.from ||
        backTo === loop.backTo ||
        (place(from) > place(loop.backTo) && place(loop.from) > place(backTo)),
    );
    const taken = beside.map(([, { out }]) => out);
    const free = [...taken.keys(), taken.length].find((out) => !taken.includes(out)) ?? 0;
    const below = beside.filter(([{ from }]) => from === loop.from).length;
    lanes.set(loop, { out: free, below });
  }
  return lanes;
}
