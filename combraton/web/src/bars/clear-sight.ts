// What of a text is in clear sight: nothing cuts it off, no soft edge fades over it, and neither the
// strip, nor the bar, nor the open panel, nor the zoom buttons cover it. These are measured, because the
// pointer goes through some of them. What else lies over it, the browser says.
import type { Box } from "../drawing/geometry.ts";
import { readable } from "../drawing/view.ts";
import type { Line, Spot } from "./read-commands.ts";
import { isField, linesOfField } from "./typed-text.ts";

type Span = readonly [from: number, to: number];

// Whether a part is in sight along one side. Of what is wider than the place, the side that matters.
function isWithin([from, to]: Span, [low, high]: Span, side: Spot["side"]): boolean {
  if (high <= low) return false;
  if (to - from <= high - low + 1) return from >= low - 1 && to <= high + 1;
  return side === "start" ? from >= low - 1 && from < high : to <= high + 1 && to > low;
}

/** How far to move so that a part stands inside. What does not fit shows the side that matters. */
export function shiftInto([from, to]: Span, [low, high]: Span, side: Spot["side"]): number {
  if (to - from > high - low) return side === "start" ? from - low : to - high;
  return from < low ? from - low : Math.max(0, to - high);
}

/** Which of the lines of a text are inside `free`. */
export function linesWithin(lines: readonly Box[], free: Box): readonly Line[] {
  // Each counts as wide as the widest one: what is cut off at the side is not read.
  const wide = [
    Math.min(...lines.map(({ left }) => left)),
    Math.max(...lines.map(({ right }) => right)),
  ] as const;
  return lines.map(({ left, right, top, bottom }) => {
    const isIn = (side: Spot["side"]) =>
      isWithin([top, bottom], [free.top, free.bottom], "start") &&
      isWithin(wide, [free.left, free.right], side);
    return {
      share: (right - left) / (wide[1] - wide[0]),
      start: isIn("start"),
      end: isIn("end"),
    };
  });
}

const around = (one: Box, other: Box): Box => ({
  left: Math.min(one.left, other.left),
  top: Math.min(one.top, other.top),
  right: Math.max(one.right, other.right),
  bottom: Math.max(one.bottom, other.bottom),
});

/** The lines that these words make: a word that stands beside the one before is in the same line. */
export function linesFrom(words: readonly Box[]): readonly Box[] {
  const lines: Box[] = [];
  for (const word of words) {
    const last = lines.at(-1);
    const isBeside = last !== undefined && word.top < (last.top + last.bottom) / 2;
    if (isBeside) lines[lines.length - 1] = around(last, word);
    else lines.push(word);
  }
  return lines;
}

function linesOf(text: Element): readonly Box[] {
  if (isField(text)) return linesOfField(text);
  const words: Box[] = [];
  const nodes = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  const one = document.createRange();
  while (nodes.nextNode()) {
    const { textContent } = nodes.currentNode;
    // The gap at the end of a line can reach out of its place, and there is nothing in it to read.
    if (textContent === null || textContent.trim() === "") continue;
    one.selectNodeContents(nodes.currentNode);
    // A line break has a box too, without any width.
    words.push(...[...one.getClientRects()].filter(({ width, height }) => width > 0 && height > 0));
  }
  return linesFrom(words);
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
  // What lies over the drawing covers nothing of the panel beside it.
  if (text.closest("aside")) return free;
  // Under a panel that lies over the drawing all of it is dimmed, and nobody reads there.
  if (text.closest("[inert]")) return { ...free, right: free.left, bottom: free.top };
  for (const cover of page.querySelectorAll("[data-covers]")) {
    if (cover.contains(text)) continue;
    const { top, bottom } = cover.getBoundingClientRect();
    // The strip comes before the drawing, and the bar after it.
    const isAbove = cover.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING;
    free = overlap(free, isAbove ? { ...free, top: bottom } : { ...free, bottom: top });
  }
  for (const panel of page.querySelectorAll("aside")) {
    const { left, width } = panel.getBoundingClientRect();
    if (width > 0) free = overlap(free, { ...free, right: left });
  }
  const zoom = page.querySelector('[role="group"][aria-label="Zoom"]');
  return zoom ? besides(zoom.getBoundingClientRect(), text.getBoundingClientRect(), free) : free;
}

const roomIn = ({ left, right, top, bottom }: Box) =>
  Math.max(0, right - left) * Math.max(0, bottom - top);

/** What is free beside or over the zoom buttons, whichever is more, where they lie over a text. */
export function besides(zoom: Box, text: Box, free: Box): Box {
  if (roomIn(overlap(zoom, text)) === 0) return free;
  const [beside, over] = [
    { ...free, right: Math.min(free.right, zoom.left) },
    { ...free, bottom: Math.min(free.bottom, zoom.top) },
  ];
  return roomIn(beside) > roomIn(over) ? beside : over;
}

/** Whether a text is large enough to be read. Only a drawing can be made smaller than that. */
export function isReadable(text: HTMLElement): boolean {
  const card = text.closest<HTMLElement>("[data-step]");
  // The browser rounds the width that a card has without the zoom.
  return !card || card.getBoundingClientRect().width / card.offsetWidth > readable - 0.01;
}

// Points this far apart are asked what lies on top, so that nothing wider can lie between them unseen.
const apart = 24;

// Whether something lies over a part of a text, whatever it is: a window, a menu, a notice. The browser
// knows, except for what lets the pointer through. A card has its button over its own words.
function isUnder(text: Element, { left, right, top, bottom }: Box): boolean {
  const own = text.closest("[data-step]") ?? text;
  const quarter = (bottom - top) / 4;
  for (let x = left + 1; x < right - 1 + apart; x += apart) {
    for (const y of [top + quarter, bottom - quarter]) {
      if (!own.contains(document.elementFromPoint(Math.min(x, right - 1), y))) return true;
    }
  }
  return false;
}

/** What of a text can be read on the page now. */
export interface Sight {
  readonly lines: readonly Line[];
  /** Something lies over a line that would be in clear sight without it. */
  readonly isCovered: boolean;
  /** Its place is lower than one line, so nobody can read it there, wherever it is scrolled to. */
  readonly isTooLow: boolean;
}

/** Which lines of a text are in clear sight on `page` now. */
export function sightOf(text: HTMLElement, page: Element): Sight {
  const [boxes, free] = [linesOf(text), freeAround(text, page)];
  const isLarge = isReadable(text);
  let isCovered = false;
  const lines = linesWithin(boxes, free).map((line, at) => {
    const box = boxes[at];
    const isPlaced = isLarge && box !== undefined && (line.start || line.end);
    const isHidden = isPlaced && isUnder(text, overlap(box, free));
    isCovered ||= isHidden;
    return isPlaced && !isHidden ? line : { ...line, start: false, end: false };
  });
  const height = Math.min(...boxes.map(({ top, bottom }) => bottom - top));
  const isTooLow = boxes.length > 0 && free.bottom - free.top < height - 1;
  return { lines, isCovered, isTooLow };
}

// What scrolls around a text. In a low panel that is all of it, and not the part under its tabs.
function scrollerOf(text: Element): Element | null {
  for (let up = text.closest(".overflow-auto"); up; up = up.parentElement) {
    if (getComputedStyle(up).overflowY === "auto") return up;
  }
  return null;
}

/**
 * Scrolls so that a text is in clear sight from `spot` on, as much of it as fits. At its beginning
 * what it belongs to comes too, such as the name of the step.
 */
export function bringIntoSight(text: HTMLElement, page: Element, { line, side }: Spot) {
  const behavior = "instant";
  const scroller = scrollerOf(text);
  if (line === 0) {
    text.closest("li, [data-step]")?.scrollIntoView({ block: "nearest", behavior });
    text.scrollIntoView({ block: "nearest", behavior });
  }
  const [first, next] = [linesOf(text)[0], linesOf(text)[line]];
  if (!first || !next) return;
  // Only where it stands matters: scrolling takes nothing away that lies over the page.
  if (!isReadable(text) || !linesWithin(linesOf(text), freeAround(text, page))[line]?.[side]) {
    text.scrollIntoView({ block: "start", behavior });
    scroller?.scrollBy({ top: next.top - first.top, behavior });
  }
  if (!text.closest("[data-step]")) return;
  // The browser does not know what lies over the drawing: the panel, and the zoom buttons.
  const free = freeAround(text, page);
  const { left, right, bottom } = text.getBoundingClientRect();
  const from = linesOf(text)[line]?.top ?? bottom;
  scroller?.scrollBy({
    left: shiftInto([left, right], [free.left + 12, free.right - 12], side),
    top: shiftInto([from, bottom], [free.top + 4, free.bottom - 4], "start"),
    behavior,
  });
}
