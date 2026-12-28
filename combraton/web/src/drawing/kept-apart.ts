// In a run no card hides another. Nothing here knows the screen.
import type { Box } from "./geometry.ts";
import type { Place } from "./moved.ts";

type Cards = ReadonlyMap<string, Box>;
type Way = "down" | "right" | "left" | "up";

const overlaps = (one: Box, other: Box): boolean =>
  one.left < other.right &&
  other.left < one.right &&
  one.top < other.bottom &&
  other.top < one.bottom;

const isFree = (card: Box, others: Cards) =>
  ![...others.values()].some((other) => overlaps(card, other));

const shifted = ({ left, top, right, bottom }: Box, x: number, y: number): Box => ({
  left: left + x,
  right: right + x,
  top: top + y,
  bottom: bottom + y,
});

// Where a card goes that makes room by itself. Up it would come before the steps it waits for.
const aside: readonly Way[] = ["down", "right", "left"];

// The way from a card to the first place past another one, with some air between the two.
const past: Readonly<Record<Way, (card: Box, other: Box, air: number) => Box>> = {
  down: (card, other, air) => shifted(card, 0, other.bottom + air - card.top),
  up: (card, other, air) => shifted(card, 0, other.top - air - card.bottom),
  right: (card, other, air) => shifted(card, other.right + air - card.left, 0),
  left: (card, other, air) => shifted(card, other.left - air - card.right, 0),
};

// The same card, larger by the air that it needs before and behind it on its way.
const withAir = ({ left, top, right, bottom }: Box, way: Way, air: number): Box =>
  way === "down" || way === "up"
    ? { left, right, top: top - air, bottom: bottom + air }
    : { left: left - air, right: right + air, top, bottom };

// Goes one way until nothing is there. Each step passes a card, so it ends.
function slid(card: Box, others: Cards, way: Way, air: number): Box {
  let now = card;
  for (;;) {
    // Less than a pixel is no overlap: sums of parts of pixels are never quite the same.
    const wide = withAir(now, way, air - 0.5);
    const other = [...others.values()].find((one) => overlaps(wide, one));
    if (!other) return now;
    now = past[way](now, other, air);
  }
}

function nearestWay(card: Box, others: Cards, air: number, ways = aside): Way {
  const far = (way: Way) => {
    const { left, top } = slid(card, others, way, air);
    return Math.abs(left - card.left) + Math.abs(top - card.top);
  };
  return ways.toSorted((one, other) => far(one) - far(other))[0] ?? "down";
}

// Pushes a card down where one that it stood below has grown, or came down, as far as to it.
function keptBelow(card: Box, usual: Box, others: Cards, usualOthers: Cards, air: number): Box {
  let top = card.top;
  for (const [id, other] of others) {
    const was = usualOthers.get(id);
    if (!was || was.left >= usual.right || usual.left >= was.right) continue;
    const between = usual.top - was.bottom;
    if (between >= 0 && other.bottom + Math.min(air, between) > card.top) {
      top = Math.max(top, other.bottom + air);
    }
  }
  return shifted(card, 0, top - card.top);
}

/** Where a card comes to lie that a person lets go in a run: there, or beside what it would hide. */
export const letGo = (card: Box, others: Cards, air: number): Box =>
  isFree(card, others)
    ? card
    : slid(card, others, nearestWay(card, others, air, [...aside, "up"]), air);

/**
 * The cards such that none lies over another. Those in their rows stay. One that the person moved
 * makes room, with some `air`. Which way it goes is found from the `usual` heights, so that it keeps
 * its side while a card grows, because that one asks something. The card that is `held` is under the
 * hand: it goes nowhere by itself, and no other card makes room for it.
 */
export function keptApart({
  cards,
  usual,
  moved,
  held = null,
  air,
}: {
  readonly cards: Cards;
  /** The same cards at their usual heights, as they were when the person moved one. */
  readonly usual: Cards;
  readonly moved: ReadonlyMap<string, Pick<Place, "inRun">>;
  readonly held?: string | null;
  readonly air: number;
}): Cards {
  const inRow = ([id]: readonly [string, Box]) => !moved.has(id);
  const [placed, usualPlaced] = [
    new Map([...cards].filter(inRow)),
    new Map([...usual].filter(inRow)),
  ];
  for (const [id, card] of cards) {
    const place = moved.get(id);
    if (!place || id === held) continue;
    // One that was let go in a run was put beside cards as high as they are now.
    const [was, among] = place.inRun ? [card, placed] : [usual.get(id) ?? card, usualPlaced];
    const first = isFree(was, among) ? null : nearestWay(was, among, air);
    const before = first ? slid(was, among, first, air) : was;
    const isAside = first === "left" || first === "right";
    // Once aside it stays there, also when the card that it made room for has moved on.
    const now = isAside
      ? shifted(card, before.left - was.left, 0)
      : keptBelow(card, before, placed, among, air);
    // It grew itself, down to a card below it.
    const way = first ?? (now.top === card.top ? nearestWay(card, among, air) : "down");
    placed.set(id, isFree(now, placed) ? now : slid(now, placed, way, air));
    if (!place.inRun) usualPlaced.set(id, before);
  }
  // In the order they came, because that is how they are read out.
  return new Map([...cards].map(([id, card]) => [id, placed.get(id) ?? card]));
}
