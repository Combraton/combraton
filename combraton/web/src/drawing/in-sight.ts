// Which steps of a large drawing are on the screen, and where the others are. Nothing here knows the page.
import { type Box, centre, middle } from "./geometry.ts";
import type { Layout } from "./places.ts";
import type { Size } from "./view.ts";

type Placed = Pick<Layout, "order" | "cards">;

/** Where a card is that is not in sight. */
export type Way = "above" | "below" | "left" | "right";

/** The steps by where their cards are now, each way with the nearest card first. */
export interface InSight {
  /** Their numbers, counted as the drawing is read. */
  readonly seen: readonly number[];
  readonly hidden: Readonly<Record<Way, readonly string[]>>;
}

/**
 * Whether a drawing has no room in its place at this size: one card is out of sight, wherever the
 * drawing is moved to. A card is in sight when its middle is.
 */
export function isLarger({ cards }: Placed, scale: number, free: Size): boolean {
  if (cards.size < 2) return false;
  const boxes = [...cards.values()];
  const across = boxes.map(middle);
  const lowest = Math.max(...boxes.map(centre));
  return (
    lowest * scale > free.height || (Math.max(...across) - Math.min(...across)) * scale > free.width
  );
}

function wayTo(card: Box, part: Box): Way | null {
  if (centre(card) < part.top) return "above";
  if (centre(card) > part.bottom) return "below";
  if (middle(card) < part.left) return "left";
  return middle(card) > part.right ? "right" : null;
}

const far = (card: Box, part: Box) =>
  Math.max(part.top - centre(card), centre(card) - part.bottom) +
  Math.max(0, part.left - middle(card), middle(card) - part.right);

/** What of a drawing is in this part of it. */
export function inSight({ order, cards }: Placed, part: Box): InSight {
  const seen: number[] = [];
  const hidden: Record<Way, string[]> = { above: [], below: [], left: [], right: [] };
  for (const [index, id] of order.entries()) {
    const card = cards.get(id);
    if (!card) continue;
    const way = wayTo(card, part);
    if (way === null) seen.push(index + 1);
    else hidden[way].push(id);
  }
  const farOf = (id: string) => far(cards.get(id) ?? part, part);
  for (const ids of Object.values(hidden)) ids.sort((one, other) => farOf(one) - farOf(other));
  return { seen, hidden };
}

/**
 * What you see: "steps 9 to 15 of 20". Where some between them are missing it only counts them. With two
 * paths in sight a step can stand there twice and has no one number, so it counts cards.
 */
export function seenWords(
  seen: readonly number[],
  all: number,
  what: "step" | "card" = "step",
): string {
  const [first, last] = [seen[0], seen.at(-1)];
  if (first === undefined || last === undefined) return `none of the ${all} ${what}s`;
  if (seen.length === all) return `all ${all} ${what}s`;
  const isInOne = last - first === seen.length - 1;
  if (what === "card" || !isInOne) return `${seen.length} of ${all} ${what}s`;
  if (first === last) return `step ${first} of ${all}`;
  return `steps ${first} ${seen.length === 2 ? "and" : "to"} ${last} of ${all}`;
}

/** Whether a card is not in this part of a drawing. */
export const hidesOne = ({ cards }: Placed, part: Box): boolean =>
  cards.size > 1 && [...cards.values()].some((card) => wayTo(card, part) !== null);

/** The box around some cards, or `null` around none. */
export function boxAround(cards: Placed["cards"], ids: readonly string[]): Box | null {
  const boxes = ids.flatMap((id) => cards.get(id) ?? []);
  if (boxes.length === 0) return null;
  return {
    left: Math.min(...boxes.map(({ left }) => left)),
    right: Math.max(...boxes.map(({ right }) => right)),
    top: Math.min(...boxes.map(({ top }) => top)),
    bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
  };
}

/** The box around the first of these cards, and around as many after it as there is room for. */
export function boxOfMost(cards: Placed["cards"], ids: readonly string[], room: Size): Box | null {
  let most = boxAround(cards, ids.slice(0, 1));
  for (let count = 2; count <= ids.length; count += 1) {
    const box = boxAround(cards, ids.slice(0, count));
    if (!box || box.right - box.left > room.width || box.bottom - box.top > room.height) break;
    most = box;
  }
  return most;
}
