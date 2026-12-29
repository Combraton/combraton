// Where each card of a drawing stands, worked out from its arrows. Nothing here knows the screen.
import { type Loop, rowsOf, type Shape, stepsAfter, type Workflow } from "@combraton/drawing";

import {
  arrowOf,
  type Box,
  cardWidth,
  type Edge,
  edgesOf,
  type Line,
  type Point,
  usualHeight,
} from "./geometry.ts";
import { type Handed, handedOn } from "./handed.ts";
import { keptApart } from "./kept-apart.ts";
import { rowsSeen } from "./keys.ts";
import { innermost, loopLanes, type LoopLine, loopLineOf } from "./loop-lines.ts";
import { nowhere, type Places } from "./moved.ts";

const columnWidth = 290;

// Room for the arrow and its words. Any more would only make the cards smaller on the screen.
const rowGap = 30;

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
  workflow: Shape,
  places: Places = nowhere,
): {
  readonly rows: readonly (readonly string[])[];
  readonly columns: ReadonlyMap<string, number>;
} {
  const { steps, loops } = workflow;
  const byId = new Map(steps.map((step) => [step.id, step]));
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

/**
 * The steps as a drawing is read: row by row, each from left to right. Everything that counts steps
 * counts like this. A card that stands free on the ground counts in the row that it would have.
 */
export const stepOrder = (workflow: Shape): readonly string[] => columnsOf(workflow).rows.flat();

const moved = ({ left, top, right, bottom }: Box, { x, y }: Point): Box => ({
  left: left + x,
  right: right + x,
  top: top + y,
  bottom: bottom + y,
});

/** All places, moved by the same way. */
export const movedAll = (places: ReadonlyMap<string, Box>, by: Point) =>
  new Map([...places].map(([id, box]) => [id, moved(box, by)] as const));

function cardPlaces(
  rows: readonly (readonly string[])[],
  columns: ReadonlyMap<string, number>,
  heights: ReadonlyMap<string, number>,
  text: number,
): ReadonlyMap<string, Box> {
  const heightOf = (id: string) => heights.get(id) ?? usualHeight * text;
  const places = new Map<string, Box>();
  let top = 0;
  for (const row of rows) {
    for (const id of row) {
      const left = Math.round(((columns.get(id) ?? 0) * columnWidth - cardWidth / 2) * text);
      places.set(id, { left, top, right: left + cardWidth * text, bottom: top + heightOf(id) });
    }
    top += Math.max(...row.map(heightOf)) + rowGap * text;
  }
  return places;
}

/** The rows of a drawing, and where each card stands in them before anybody moved one. */
export function rowPlaces(
  workflow: Workflow,
  heights: ReadonlyMap<string, number>,
  text: number,
  places: Places,
): {
  readonly rows: readonly (readonly string[])[];
  readonly places: ReadonlyMap<string, Box>;
} {
  const { rows, columns } = columnsOf(workflow, places);
  return { rows, places: cardPlaces(rows, columns, heights, text) };
}

// Every card where it is seen: in its row, or where the person put it.
function placesOf(
  workflow: Workflow,
  heights: ReadonlyMap<string, number>,
  text: number,
  places: Places,
): { readonly order: readonly string[]; readonly cards: ReadonlyMap<string, Box> } {
  const { places: own } = rowPlaces(workflow, heights, text, places);
  const order = stepOrder(workflow);
  const cards = order.map((id) => {
    const height = heights.get(id) ?? usualHeight * text;
    const box = own.get(id) ?? { left: 0, top: 0, right: cardWidth * text, bottom: height };
    return [id, moved(box, places.get(id) ?? { x: 0, y: 0 })] as const;
  });
  return { order, cards: new Map(cards) };
}

// How wide the words beside a loop are at most, and how much room one below the other they need.
const loopWordsWidth = 176;
const loopWordsHeight = 74;

// The words of all loops of one side stand past the outermost line, and never on each other.
function placeLoopWords(lines: readonly LoopLine[], text: number): readonly LoopLine[] {
  const placed = (side: "left" | "right") => {
    const own = lines
      .filter((line) => line.side === side)
      .toSorted((one, other) => one.words.y - other.words.y);
    const xs = own.map(({ words }) => words.x);
    const x = side === "right" ? Math.max(...xs) : Math.min(...xs);
    let last = Number.NEGATIVE_INFINITY;
    return own.map((line) => {
      last = Math.max(line.words.y, last + loopWordsHeight * text);
      return { ...line, words: { x, y: last } };
    });
  };
  return [...placed("left"), ...placed("right")];
}

function loopLines(
  workflow: Workflow,
  places: ReadonlyMap<string, Box>,
  text: number,
): readonly LoopLine[] {
  const lanes = loopLanes(workflow);
  const lines = workflow.loops.flatMap(
    (loop) => loopLineOf(loop, places, lanes.get(loop) ?? innermost) ?? [],
  );
  return placeLoopWords(lines, text);
}

/** So much air has a card that made room for another in a run. The arrow between them can be seen. */
export const airApart = 40;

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

/** A whole drawing, laid out: every place and line in it, and its size. */
export interface Layout {
  readonly width: number;
  readonly height: number;
  /** Where the middle of the first row stands. It moves when a card is put past the left or upper edge. */
  readonly origin: Point;
  /** The cards as they are seen, row by row. */
  readonly rows: readonly (readonly string[])[];
  /** The cards as they are read out and counted. It does not change when one is moved. */
  readonly order: readonly string[];
  readonly cards: ReadonlyMap<string, Box>;
  readonly arrows: readonly (Edge & Line)[];
  readonly handed: readonly Handed[];
  readonly loops: readonly LoopLine[];
  readonly frames: readonly { readonly backTo: Loop["backTo"]; readonly box: Box }[];
}

/**
 * Lays a drawing out. `heights` are those of the cards as they are on the screen, `text` says how large
 * the person has made the text (2 for twice the usual size), and `places` which cards they moved. In a
 * run the cards are kept `apart`, but for the one that is `held`.
 */
export function layoutOf(
  workflow: Workflow,
  heights: ReadonlyMap<string, number>,
  text = 1,
  places: Places = nowhere,
  apart: { readonly held: string | null } | null = null,
): Layout {
  const { order, cards: put } = placesOf(workflow, heights, text, places);
  const first = apart
    ? keptApart({
        cards: put,
        usual: placesOf(workflow, new Map(), text, places).cards,
        moved: places,
        held: apart.held,
        air: airApart * text,
      })
    : put;
  const wide = loopWordsWidth * text;
  const words = loopLines(workflow, first, text).map(({ side, words: { x, y } }) => ({
    left: side === "right" ? x : x - wide,
    right: side === "right" ? x + wide : x,
    bottom: y + (loopWordsHeight * text) / 2,
  }));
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
    height: Math.max(...edges.map(({ bottom }) => bottom)) - top + 12,
    origin,
    rows: rowsSeen(cards, usualHeight * text),
    order,
    cards,
    arrows,
    handed: handedOn(workflow, cards, arrows),
    loops: loopLines(workflow, cards, text),
    frames: targets
      .filter((backTo) => cards.has(backTo))
      .map((backTo) => ({ backTo, box: loopFrame(workflow, backTo, cards) })),
  };
}
