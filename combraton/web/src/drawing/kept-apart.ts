// In a run no card hides another. Nothing here knows the screen.
import type { Box } from "./geometry.ts";

// So much air is left beside a card that had to make room.
const air = 16;

const overlaps = (one: Box, other: Box): boolean =>
  one.left < other.right &&
  other.left < one.right &&
  one.top < other.bottom &&
  other.top < one.bottom;

const shifted = ({ left, top, right, bottom }: Box, x: number, y: number): Box => ({
  left: left + x,
  right: right + x,
  top: top + y,
  bottom: bottom + y,
});

// The nearest place that is free: straight down, or aside where that is nearer.
function freePlace(card: Box, others: readonly Box[]): Box {
  if (!others.some((other) => overlaps(card, other))) return card;
  const places = others.flatMap((other) => [
    shifted(card, 0, other.bottom + air - card.top),
    shifted(card, other.right + air - card.left, 0),
    shifted(card, other.left - air - card.right, 0),
  ]);
  const way = (place: Box) => Math.abs(place.left - card.left) + Math.abs(place.top - card.top);
  const free = places
    .filter((place) => place.top >= card.top && !others.some((other) => overlaps(place, other)))
    .toSorted((one, other) => way(one) - way(other));
  // Below the lowest of the others there is always room.
  return free[0] ?? card;
}

/**
 * The cards such that none lies over another. Those in their rows stay. One that the person moved
 * makes room where it would hide another, because a card grows when it asks something.
 */
export function keptApart(
  cards: ReadonlyMap<string, Box>,
  moved: { readonly has: (stepId: string) => boolean },
): ReadonlyMap<string, Box> {
  const placed = new Map([...cards].filter(([id]) => !moved.has(id)));
  for (const [id, card] of cards) {
    if (moved.has(id)) placed.set(id, freePlace(card, [...placed.values()]));
  }
  // In the order they came, because that is how they are read out.
  return new Map([...cards].map(([id, card]) => [id, placed.get(id) ?? card]));
}
