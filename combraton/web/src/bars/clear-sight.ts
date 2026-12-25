// What of a text is in clear sight: nothing cuts it off, no soft edge fades over it, and neither the
// strip, nor the bar, nor the open panel covers it.
import type { Box } from "../drawing/geometry.ts";
import type { Ends } from "./read-commands.ts";

type Side = readonly [from: number, to: number];

// Whether a part is in sight along one side. Of what is wider than the place, the end that matters.
function isWithin([from, to]: Side, [low, high]: Side, end: keyof Ends): boolean {
  if (high <= low) return false;
  if (to - from <= high - low + 1) return from >= low - 1 && to <= high + 1;
  return end === "first" ? from >= low - 1 && from < high : to <= high + 1 && to > low;
}

/** How far to move so that a part stands inside. What does not fit shows the end that matters. */
export function shiftInto([from, to]: Side, [low, high]: Side, end: keyof Ends): number {
  if (to - from > high - low) return end === "first" ? from - low : to - high;
  return from < low ? from - low : Math.max(0, to - high);
}

/** Which ends of a text are inside `free`. `lines` are its lines from the first to the last. */
export function endsWithin(lines: readonly Box[], free: Box): Ends {
  const [first, last] = [lines[0], lines.at(-1)];
  if (!first || !last) return { first: false, last: false };
  // As wide as its widest line, because the lines between the two are to be read too.
  const wide = [
    Math.min(...lines.map(({ left }) => left)),
    Math.max(...lines.map(({ right }) => right)),
  ] as const;
  const isIn = (line: Box, end: keyof Ends) =>
    isWithin([line.top, line.bottom], [free.top, free.bottom], end) &&
    isWithin(wide, [free.left, free.right], end);
  return { first: isIn(first, "first"), last: isIn(last, "last") };
}

function linesOf(text: Element): readonly Box[] {
  const all = document.createRange();
  all.selectNodeContents(text);
  return [...all.getClientRects()].filter(({ height }) => height > 0);
}

const overlap = (one: Box, other: Box): Box => ({
  left: Math.max(one.left, other.left),
  top: Math.max(one.top, other.top),
  right: Math.min(one.right, other.right),
  bottom: Math.min(one.bottom, other.bottom),
});

// The part of the page in which nothing hides a text, as everything stands now.
function freeAround(text: Element, page: Element): Box {
  let free: Box = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  for (let up = text.parentElement; up; up = up.parentElement) {
    if (getComputedStyle(up).overflow !== "visible") {
      free = overlap(free, up.getBoundingClientRect());
    }
    for (const edge of up.querySelectorAll<HTMLElement>(":scope > [data-more]")) {
      const { top, bottom } = edge.getBoundingClientRect();
      free = overlap(
        free,
        edge.dataset.more === "above" ? { ...free, top: bottom } : { ...free, bottom: top },
      );
    }
  }
  for (const cover of page.querySelectorAll("[data-covers]")) {
    if (cover.contains(text)) continue;
    const { top, bottom } = cover.getBoundingClientRect();
    // The strip comes before the drawing, and the bar after it.
    const isAbove = cover.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING;
    free = overlap(free, isAbove ? { ...free, top: bottom } : { ...free, bottom: top });
  }
  const panel = page.querySelector("aside")?.getBoundingClientRect();
  return panel ? overlap(free, { ...free, right: panel.left }) : free;
}

/** Which ends of a text are in clear sight on `page` now. */
export const sightOf = (text: Element, page: Element): Ends =>
  endsWithin(linesOf(text), freeAround(text, page));

/** Scrolls so that a text, or that end of it, is in clear sight, with what it belongs to if it fits. */
export function bringIntoSight(text: Element, page: Element, end: keyof Ends) {
  const behavior = "instant";
  const around = text.closest("li, [data-step]");
  if (end === "first") {
    around?.scrollIntoView({ block: "nearest", behavior });
    text.scrollIntoView({ block: "nearest", behavior });
  }
  // What is taller than its place.
  if (!sightOf(text, page)[end]) {
    text.scrollIntoView({ block: end === "first" ? "start" : "end", behavior });
  }
  // The browser does not know that the panel lies over the drawing.
  const { left, right } = freeAround(text, page);
  const box = text.getBoundingClientRect();
  const by = shiftInto([box.left, box.right], [left + 12, right - 12], end);
  if (by !== 0) text.closest(".overflow-auto")?.scrollBy({ left: by, behavior });
}
