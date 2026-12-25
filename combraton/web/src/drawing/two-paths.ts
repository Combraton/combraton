// Both paths of a piece of work on one drawing: the steps they share on top, and below them one
// column for each path. Nothing here knows the screen.
import { rowsOf, type Step, type Workflow } from "@combraton/drawing";
import type { PathName, RunView, StepView } from "@combraton/drawing/views";

import {
  arrowOf,
  type Box,
  edgesOf,
  loopLanes,
  type LoopLine,
  loopLineOf,
  type Point,
} from "./geometry.ts";
import type { CardModel } from "./cards.ts";
import { cardWidth, columnsOf, type Layout, movedAll, usualHeight } from "./places.ts";

/** Whose card it is: that of one path, or of both where they share the step. */
export type Whose = PathName | "both";

/** What the drawing calls the two paths, and the steps that both have. */
export const drawnPaths: Readonly<Record<Whose, string>> = {
  first: "First path",
  second: "New path",
  both: "Both paths",
};

/**
 * Whether a card is small, because its path stands beside another one. What waits for the person or
 * has failed is always whole.
 */
export function isSmall(card: CardModel, whose: Whose | undefined): boolean {
  if (whose === undefined || whose === "both") return false;
  return card.requests.length === 0 && card.state?.tone !== "failed" && card.loud !== "needsYou";
}

/** The name of a card on a drawing of two paths. A step that both share has one card. */
export const cardKey = (whose: Whose, stepId: string): string =>
  whose === "both" ? stepId : `${whose}:${stepId}`;

/** What the first path was asked, where the two part before any step. No step can be called so. */
export const askedKey = ":asked";

const atWork: readonly StepView["state"][] = ["waiting", "working", "needsYou"];

/**
 * The steps whose results count on both paths. The second path says what it took over. A step is no
 * longer shared once either path has done it, or one before it, again.
 */
export function sharedSteps(first: RunView, second: RunView): ReadonlySet<string> {
  const before = new Map(first.steps.map((view) => [view.stepId, view]));
  const taken = new Set(second.steps.filter((view) => view.reused).map(({ stepId }) => stepId));
  const isSame = (id: string) => {
    const view = before.get(id);
    if (!view || !taken.has(id) || atWork.includes(view.state)) return false;
    return view.startedAt === null || view.startedAt <= second.startedAt;
  };
  const shared = new Set<string>();
  const steps = new Map(second.workflow.steps.map((step) => [step.id, step]));
  for (const id of rowsOf(second.workflow).flat()) {
    if (isSame(id) && steps.get(id)?.after.every((one) => shared.has(one))) shared.add(id);
  }
  return shared;
}

/** The drawing of each path. */
export type Drawings = Readonly<Record<PathName, Workflow>>;

/** A drawing of two paths, laid out, with the places of their names and of what was asked. */
export interface PathsLayout extends Layout {
  readonly heads: Readonly<Record<PathName, Point>>;
  /** Only where the paths share no step. */
  readonly asked: Box | null;
}

const pathCardWidth = 220;
const pathColumn = 232;
/** How high a card of a path is until it has been measured. */
const pathCardHeight = 56;
const sharedColumn = 290;
const rowGap = 28;
// The names of the paths stand in this room above their cards.
const headRoom = 30;
const headAbove = 26;
const betweenPaths = 28;
const askedSize = { width: 340, height: 78 };
const askedGap = 36;

/** One path with its cards named for the drawing of both. */
interface Part {
  readonly path: PathName;
  readonly workflow: Workflow;
  readonly own: ReadonlySet<string>;
  readonly rows: readonly (readonly string[])[];
  readonly columns: ReadonlyMap<string, number>;
}

// The steps and loops that lie wholly among the named ones.
function only(workflow: Workflow, isIn: (id: string) => boolean): Workflow {
  const steps = workflow.steps
    .filter(({ id }) => isIn(id))
    .map((step): Step => ({ ...step, after: step.after.filter(isIn) }));
  const loops = workflow.loops.filter(({ from, backTo }) => isIn(from) && isIn(backTo));
  return { ...workflow, steps, loops };
}

/** The drawing of one path with the names that its cards have beside the other path. */
export function keyed(workflow: Workflow, path: PathName, shared: ReadonlySet<string>): Workflow {
  const keyOf = (id: string) => cardKey(shared.has(id) ? "both" : path, id);
  return {
    ...workflow,
    steps: workflow.steps.map((step): Step => ({
      ...step,
      id: keyOf(step.id),
      after: step.after.map(keyOf),
    })),
    loops: workflow.loops.map((loop) => ({
      ...loop,
      from: keyOf(loop.from),
      backTo: keyOf(loop.backTo),
    })),
  };
}

function partOf(drawings: Drawings, path: PathName, shared: ReadonlySet<string>): Part {
  const workflow = keyed(drawings[path], path, shared);
  const own = new Set(workflow.steps.map(({ id }) => id).filter((id) => !shared.has(id)));
  return { path, workflow, own, ...columnsOf(only(workflow, (id) => own.has(id))) };
}

/** Both drawings as one: each shared step once, as the first path has it, then each path's own. */
export function joined(drawings: Drawings, shared: ReadonlySet<string>): Workflow {
  const first = keyed(drawings.first, "first", shared);
  const second = keyed(drawings.second, "second", shared);
  const isOwn = ({ id }: Step) => !shared.has(id);
  const isOwnLoop = ({ from }: Workflow["loops"][number]) => !shared.has(from);
  return {
    ...first,
    steps: [...first.steps, ...second.steps.filter(isOwn)],
    loops: [...first.loops, ...second.loops.filter(isOwnLoop)],
  };
}

const boxAt = (centre: number, top: number, width: number, height: number): Box => {
  const left = Math.round(centre - width / 2);
  return { left, top, right: left + width, bottom: top + height };
};

type Rows = readonly (readonly { readonly id: string; readonly column: number }[])[];

// Puts rows of cards one below the other, and says where the next row would begin.
function stack(
  rows: Rows,
  from: number,
  size: { readonly width: number; readonly height: number; readonly column: number },
  heights: ReadonlyMap<string, number>,
): { readonly places: ReadonlyMap<string, Box>; readonly end: number } {
  const places = new Map<string, Box>();
  let top = from;
  for (const row of rows) {
    const high = row.map(({ id }) => heights.get(id) ?? size.height);
    row.forEach(({ id, column }, index) =>
      places.set(id, boxAt(column * size.column, top, size.width, high[index] ?? size.height)),
    );
    top += Math.max(0, ...high) + rowGap;
  }
  return { places, end: top };
}

const withColumns = ({ rows, columns }: Pick<Part, "rows" | "columns">): Rows =>
  rows.map((row) => row.map((id) => ({ id, column: columns.get(id) ?? 0 })));

/** The rows of both paths beside each other, so that the same step stands at the same height. */
const sideBySide = <One>(first: readonly (readonly One[])[], second: readonly (readonly One[])[]) =>
  Array.from({ length: Math.max(first.length, second.length) }, (_, index) => [
    ...(first[index] ?? []),
    ...(second[index] ?? []),
  ]);

const pick = (places: ReadonlyMap<string, Box>, ids: ReadonlySet<string>) =>
  new Map([...places].filter(([id]) => ids.has(id)));

// How far a loop reaches out, without the words that stand beside it on the drawing of one path.
const loopReach = ({ side, words: { x } }: LoopLine) => (side === "right" ? x - 8 : x + 8);

function loopsAmong(part: Part, places: ReadonlyMap<string, Box>): readonly LoopLine[] {
  const lanes = loopLanes(part.workflow);
  const outside = part.path === "first" ? "left" : "right";
  return part.workflow.loops.flatMap((loop) => {
    const isOwn = part.own.has(loop.from) && part.own.has(loop.backTo);
    // A loop back to a shared step goes around the outside, away from the other path.
    const side = part.own.has(loop.from) && !isOwn ? outside : undefined;
    const around = isOwn ? pick(places, part.own) : places;
    return loopLineOf(loop, around, lanes.get(loop) ?? 0, side) ?? [];
  });
}

/** How far a path reaches to both sides of its middle, with the loops that lie inside it. */
function reachOf(part: Part, places: ReadonlyMap<string, Box>) {
  const boxes = [...places.values()];
  const loops = loopsAmong(part, places).map(loopReach);
  return {
    left: Math.min(0, ...boxes.map(({ left }) => left), ...loops),
    right: Math.max(0, ...boxes.map(({ right }) => right), ...loops),
  };
}

// The two paths at both sides of the middle, with room for the loops between them.
function parted(first: Part, second: Part, places: ReadonlyMap<string, Box>) {
  const own = { first: pick(places, first.own), second: pick(places, second.own) };
  const apart = reachOf(first, own.first).right + betweenPaths - reachOf(second, own.second).left;
  const aside = Math.round(apart / 2);
  const all = [
    ...movedAll(own.first, { x: -aside, y: 0 }),
    ...movedAll(own.second, { x: aside, y: 0 }),
  ];
  return { places: new Map(all), aside };
}

/** Every line of the drawing, once its cards have their places. */
function linesOf(
  parts: Readonly<Record<PathName, Part>>,
  shared: ReadonlySet<string>,
  cards: ReadonlyMap<string, Box>,
  asked: Box | null,
): Pick<Layout, "arrows" | "loops"> {
  const { first, second } = parts;
  const all = [...cards.values()];
  const steps = [first, second].flatMap(({ workflow }) => workflow.steps);
  const edges = new Map(edgesOf({ steps }).map((edge) => [`${edge.from} ${edge.to}`, edge]));
  const arrows = [...edges.values()].flatMap((edge) => {
    const [from, to] = [cards.get(edge.from), cards.get(edge.to)];
    return from && to ? [{ ...edge, ...arrowOf(from, to, all) }] : [];
  });
  const starts = asked === null ? [] : steps.filter(({ after }) => after.length === 0);
  const fromAsked = starts.flatMap(({ id }) => {
    const to = cards.get(id);
    return asked && to ? [{ from: askedKey, to: id, ...arrowOf(asked, to, all) }] : [];
  });
  const loopsOf = (part: Part) => {
    const near = pick(cards, new Set([...part.own, ...shared]));
    // A loop between two shared steps is there once.
    return loopsAmong(part, near).filter(
      ({ loop }) => part.path === "first" || part.own.has(loop.from),
    );
  };
  return { arrows: [...fromAsked, ...arrows], loops: [...loopsOf(first), ...loopsOf(second)] };
}

/** Lays both paths out. `heights` are those of the cards as they are on the screen, by their keys. */
export function pathsLayout(
  drawings: Drawings,
  shared: ReadonlySet<string>,
  heights: ReadonlyMap<string, number>,
): PathsLayout {
  const [first, second] = [partOf(drawings, "first", shared), partOf(drawings, "second", shared)];
  const parts = { first, second };
  const top = columnsOf(only(first.workflow, (id) => shared.has(id)));
  const usual = { width: cardWidth, height: usualHeight, column: sharedColumn };
  const above = stack(withColumns(top), 0, usual, heights);
  const start = shared.size > 0 ? above.end : askedSize.height + askedGap;
  const small = { width: pathCardWidth, height: pathCardHeight, column: pathColumn };
  const rows = sideBySide(withColumns(first), withColumns(second));
  const below = stack(rows, start + headRoom, small, heights);
  const { places: own, aside } = parted(first, second, below.places);
  const places = new Map([...above.places, ...own]);
  const asked = shared.size > 0 ? null : boxAt(0, 0, askedSize.width, askedSize.height);

  const boxes = [...places.values(), ...(asked ? [asked] : [])];
  const reaches = linesOf(parts, shared, places, asked).loops.map(loopReach);
  // As wide to both sides, so that what the paths share stands in the middle.
  const half = Math.max(
    ...boxes.flatMap((box) => [-box.left, box.right]),
    ...reaches.map((x) => Math.abs(x)),
  );
  const left = -half - 12;
  const by = { x: -left, y: 12 };
  const cards = movedAll(places, by);
  const askedAt = asked && (movedAll(new Map([[askedKey, asked]]), by).get(askedKey) ?? null);
  const headAt = (x: number) => ({ x: x - left, y: start + headRoom - headAbove + 12 });
  return {
    width: 2 * (half + 12),
    height: Math.max(...boxes.map(({ bottom }) => bottom)) + 24,
    rows: [...top.rows, ...sideBySide(first.rows, second.rows)],
    cards,
    ...linesOf(parts, shared, cards, askedAt),
    handed: [],
    frames: [],
    heads: { first: headAt(-aside), second: headAt(aside) },
    asked: askedAt,
  };
}
