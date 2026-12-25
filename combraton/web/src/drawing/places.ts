// Where each card of a drawing stands, worked out from its arrows. Nothing here knows the screen.
import { type Loop, rowsOf, type Step, stepsAfter, type Workflow } from "@combraton/drawing";

import {
  arrowOf,
  type Box,
  type Edge,
  edgesOf,
  type Line,
  loopLanes,
  type LoopLine,
  loopLineOf,
  middle,
  type Point,
} from "./geometry.ts";
import { rowsSeen } from "./keys.ts";
import { nowhere, type Places } from "./moved.ts";

/** How wide every card is. */
export const cardWidth = 264;
const columnWidth = 290;
/** How high a card is until it has been measured. */
export const usualHeight = 74;

// A long drawing stands closer together, so that it still fits on a screen.
const gapOf = (rows: number) => (rows <= 4 ? 52 : rows <= 6 ? 40 : 30);

const mean = (numbers: readonly number[]) =>
  numbers.reduce((sum, one) => sum + one, 0) / numbers.length;

// Puts the cards of a row as near to where they want to be as they can, one column apart. Those
// that want the same place share the way between them.
function spread(wishes: readonly number[]): readonly number[] {
  const groups: number[][] = [];
  wishes.forEach((wish, index) => {
    groups.push([wish - index]);
    for (;;) {
      const [before, last] = groups.slice(-2);
      if (!before || !last || mean(before) < mean(last)) return;
      before.push(...last);
      groups.pop();
    }
  });
  return groups
    .flatMap((group) => group.map(() => mean(group)))
    .map((shift, index) => shift + index);
}

/**
 * The steps of each row from left to right, and the column of each step. 0 is the middle. A card
 * that stands free on the ground (`places`) takes no room in a row.
 */
export function columnsOf(
  workflow: Workflow,
  places: Places = nowhere,
): {
  readonly rows: readonly (readonly string[])[];
  readonly columns: ReadonlyMap<string, number>;
} {
  const { steps, loops } = workflow;
  const byId = new Map<string, Step>(steps.map((step) => [step.id, step]));
  const columns = new Map<string, number>();
  const wishOf = (id: string) => {
    const above = (byId.get(id)?.after ?? []).flatMap((one) => columns.get(one) ?? []);
    return above.length === 0 ? 0 : mean(above);
  };
  // Of two that want the same place, the one with a loop goes to the right, where its line is.
  const isInLoop = (id: string) =>
    Number(loops.some(({ from, backTo }) => from === id || backTo === id));
  const rows = rowsOf(workflow).map((all) => {
    const row = all.filter((id) => !places.get(id)?.free);
    const sorted = row.toSorted(
      (one, other) => wishOf(one) - wishOf(other) || isInLoop(one) - isInLoop(other),
    );
    const found = spread(sorted.map(wishOf));
    sorted.forEach((id, index) => columns.set(id, found[index] ?? 0));
    return sorted;
  });
  return { rows: rows.filter((row) => row.length > 0), columns };
}

const moved = ({ left, top, right, bottom }: Box, { x, y }: Point): Box => ({
  left: left + x,
  right: right + x,
  top: top + y,
  bottom: bottom + y,
});

const movedAll = (places: ReadonlyMap<string, Box>, by: Point) =>
  new Map([...places].map(([id, box]) => [id, moved(box, by)] as const));

function cardPlaces(
  rows: readonly (readonly string[])[],
  columns: ReadonlyMap<string, number>,
  heights: ReadonlyMap<string, number>,
): ReadonlyMap<string, Box> {
  const heightOf = (id: string) => heights.get(id) ?? usualHeight;
  const places = new Map<string, Box>();
  let top = 0;
  for (const row of rows) {
    for (const id of row) {
      const left = Math.round((columns.get(id) ?? 0) * columnWidth - cardWidth / 2);
      places.set(id, { left, top, right: left + cardWidth, bottom: top + heightOf(id) });
    }
    top += Math.max(...row.map(heightOf)) + gapOf(rows.length);
  }
  return places;
}

/** The rows of a drawing, and where each card stands in them before anybody moved one. */
export function rowPlaces(
  workflow: Workflow,
  heights: ReadonlyMap<string, number>,
  places: Places,
): {
  readonly rows: readonly (readonly string[])[];
  readonly places: ReadonlyMap<string, Box>;
} {
  const { rows, columns } = columnsOf(workflow, places);
  return { rows, places: cardPlaces(rows, columns, heights) };
}

// Every card where it is seen: in its row, or where the person put it.
function placesOf(
  workflow: Workflow,
  heights: ReadonlyMap<string, number>,
  places: Places,
): { readonly order: readonly string[]; readonly cards: ReadonlyMap<string, Box> } {
  const { rows, places: own } = rowPlaces(workflow, heights, places);
  const free = workflow.steps.filter(({ id }) => places.get(id)?.free).map(({ id }) => id);
  const order = [...rows.flat(), ...free];
  const cards = order.map((id) => {
    const height = heights.get(id) ?? usualHeight;
    const box = own.get(id) ?? { left: 0, top: 0, right: cardWidth, bottom: height };
    return [id, moved(box, places.get(id) ?? { x: 0, y: 0 })] as const;
  });
  return { order, cards: new Map(cards) };
}

/** How wide the words beside a loop are at most, and how much room one below the other they need. */
export const loopWordsWidth = 150;
const loopWordsHeight = 74;

// The words of all loops of one side stand past the outermost line, and never on each other.
function placeLoopWords(lines: readonly LoopLine[]): readonly LoopLine[] {
  const placed = (side: "left" | "right") => {
    const own = lines
      .filter((line) => line.side === side)
      .toSorted((one, other) => one.words.y - other.words.y);
    const xs = own.map(({ words }) => words.x);
    const x = side === "right" ? Math.max(...xs) : Math.min(...xs);
    let last = Number.NEGATIVE_INFINITY;
    return own.map((line) => {
      last = Math.max(line.words.y, last + loopWordsHeight);
      return { ...line, words: { x, y: last } };
    });
  };
  return [...placed("left"), ...placed("right")];
}

function loopLines(workflow: Workflow, places: ReadonlyMap<string, Box>): readonly LoopLine[] {
  const lanes = loopLanes(workflow);
  const lines = workflow.loops.flatMap(
    (loop) => loopLineOf(loop, places, lanes.get(loop) ?? 0) ?? [],
  );
  return placeLoopWords(lines);
}

// The box around the steps that a loop repeats: from the one it goes back to, to its own.
function loopFrame(workflow: Workflow, target: string, places: ReadonlyMap<string, Box>): Box {
  const own = workflow.loops.filter(({ backTo }) => backTo === target).map(({ from }) => from);
  const later = stepsAfter(workflow, target);
  const repeated = [...later].filter((id) =>
    own.some((from) => from === id || stepsAfter(workflow, id).has(from)),
  );
  const boxes = [target, ...repeated].flatMap((id) => places.get(id) ?? []);
  return {
    left: Math.min(...boxes.map(({ left }) => left)) - 10,
    top: Math.min(...boxes.map(({ top }) => top)) - 9,
    right: Math.max(...boxes.map(({ right }) => right)) + 10,
    bottom: Math.max(...boxes.map(({ bottom }) => bottom)) + 9,
  };
}

/** What a step hands on, and where these words stand. */
export interface Handed {
  readonly from: string;
  readonly words: string;
  readonly at: Point;
}

// Words on a line that runs from side to side would lie on the cards when there is little room.
const isOnACard = (words: string, { x, y }: Point, places: ReadonlyMap<string, Box>) =>
  [...places.values()].some(
    ({ left, right, top, bottom }) =>
      x + wordsWidth(words) / 2 > left &&
      x - wordsWidth(words) / 2 < right &&
      y + 12 > top &&
      y - 12 < bottom,
  );

const letterWidth = 6.9;
const wordsWidth = (words: string) => Math.min(240, words.length * letterWidth + 22);

// On the line where a step has only one, else just under the step, before its lines part. Two that
// would touch both go under their own steps.
function handedOn(
  workflow: Workflow,
  places: ReadonlyMap<string, Box>,
  arrows: readonly (Edge & Line)[],
): readonly Handed[] {
  const all = workflow.steps.flatMap((step) => {
    const [first, ...more] = arrows.filter(({ from }) => from === step.id);
    const box = places.get(step.id);
    if (!first || !box || !("gives" in step) || step.gives === "") return [];
    const isBeside = first.head !== undefined;
    const under = {
      x: middle(box),
      y: isBeside ? box.bottom + 14 : Math.max(first.words.y, box.bottom + 14),
    };
    const isFree = !(isBeside && isOnACard(step.gives, first.words, places));
    const at = more.length === 0 && isFree ? first.words : under;
    return [{ from: step.id, words: step.gives, at, under }];
  });
  const touches = (one: (typeof all)[number], other: (typeof all)[number]) =>
    one !== other &&
    Math.abs(one.at.y - other.at.y) < 24 &&
    Math.abs(one.at.x - other.at.x) < (wordsWidth(one.words) + wordsWidth(other.words)) / 2 + 6;
  return all.map(({ under, ...one }) => {
    const crowded = all.some(
      (other) => touches({ ...one, under }, other) && other.from !== one.from,
    );
    return crowded ? { ...one, at: under } : one;
  });
}

/** A whole drawing, laid out: every place and line in it, and its size. */
export interface Layout {
  readonly width: number;
  readonly height: number;
  /** Where the middle of the first row stands. It moves when a card is put past the left or upper edge. */
  readonly origin: Point;
  /** The cards as they are seen, row by row. */
  readonly rows: readonly (readonly string[])[];
  /** The cards as they are read out. It does not change while one is moved. */
  readonly order: readonly string[];
  readonly cards: ReadonlyMap<string, Box>;
  readonly arrows: readonly (Edge & Line)[];
  readonly handed: readonly Handed[];
  readonly loops: readonly LoopLine[];
  readonly frames: readonly { readonly backTo: Loop["backTo"]; readonly box: Box }[];
}

/**
 * Lays a drawing out. `heights` are those of the cards as they are on the screen, `places` says which
 * ones the person moved.
 */
export function layoutOf(
  workflow: Workflow,
  heights: ReadonlyMap<string, number>,
  places: Places = nowhere,
): Layout {
  const { order, cards: first } = placesOf(workflow, heights, places);
  const words = loopLines(workflow, first).map(({ side, words: { x } }) =>
    side === "right"
      ? { left: x, right: x + loopWordsWidth }
      : { left: x - loopWordsWidth, right: x },
  );
  const boxes = first.size > 0 ? [...first.values()] : [{ left: 0, top: 0, right: 0, bottom: 0 }];
  const edges = [...boxes, ...words];
  const left = Math.min(...edges.map((one) => one.left)) - 12;
  const top = Math.min(...boxes.map((one) => one.top)) - 12;
  const origin = { x: -left, y: -top };
  const cards = movedAll(first, origin);
  const all = [...cards.values()];
  const arrows = edgesOf(workflow).flatMap((edge) => {
    const [from, to] = [cards.get(edge.from), cards.get(edge.to)];
    return from && to ? [{ ...edge, ...arrowOf(from, to, all) }] : [];
  });
  const targets = [...new Set(workflow.loops.map(({ backTo }) => backTo))];
  return {
    width: Math.max(...edges.map((one) => one.right)) - left + 12,
    height: Math.max(...boxes.map(({ bottom }) => bottom)) - top + 12,
    origin,
    rows: rowsSeen(cards, usualHeight),
    order,
    cards,
    arrows,
    handed: handedOn(workflow, cards, arrows),
    loops: loopLines(workflow, cards),
    frames: targets
      .filter((backTo) => cards.has(backTo))
      .map((backTo) => ({ backTo, box: loopFrame(workflow, backTo, cards) })),
  };
}
