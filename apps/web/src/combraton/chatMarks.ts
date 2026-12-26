// Marks the words that were found in the lines on the screen, and opens what is folded around them.
import "./chatSearch.css";

import { findThreadSearchOccurrences } from "@combraton-base/shared/threadSearch";

import {
  collectFindRuns,
  findRunRange,
  revealFolded,
} from "../components/chat/threadFindHighlights";

const name = "combraton-chat-search";
const lineOf = "[data-timeline-row-id]";
const entryOf = "[data-work-entry-id]";
// A menu says whether it is open in the same way, but nothing of the chat is folded in it.
const folds = "[aria-expanded]:not([aria-haspopup])";

// An output of thousands of lines can hold a short word on each. Nobody looks at so many marks.
const mostMarks = 3000;

function rangesIn(element: Element, query: string): Range[] {
  return collectFindRuns(element).flatMap((run) => {
    const lengths: number[] = [];
    const offsets = findThreadSearchOccurrences(run.text, query, lengths);
    return offsets.flatMap((offset, index) => {
      const range = findRunRange(run, offset, lengths[index] ?? 0);
      return range ? [range] : [];
    });
  });
}

// A long output scrolls on its own and opens at its end, which may be far from the word.
function scrollInside(entry: Element, range: Range) {
  for (
    let box = range.startContainer.parentElement;
    box !== null && box !== entry;
    box = box.parentElement
  ) {
    if (box.scrollHeight <= box.clientHeight + 1) continue;
    if (!/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
    const middle = (box.clientHeight - range.getBoundingClientRect().height) / 2;
    box.scrollTop += range.getBoundingClientRect().top - box.getBoundingClientRect().top - middle;
    return;
  }
}

/** What a box does to the words in it that have no room. */
interface Box {
  readonly edge: DOMRect;
  readonly scrolls: boolean;
  readonly cuts: boolean;
  /** Where its words end. Three dots stand over the last letters that would still have room. */
  readonly end: number;
}

function boxOf(element: Element): Box {
  const { overflowX, overflowY, textOverflow, fontSize } = getComputedStyle(element);
  const overflow = `${overflowX} ${overflowY}`;
  const edge = element.getBoundingClientRect();
  const dots = textOverflow === "ellipsis" && element.scrollWidth > element.clientWidth;
  return {
    edge,
    scrolls: /auto|scroll/.test(overflow),
    cuts: /hidden|clip/.test(overflow),
    end: edge.right - (dots ? Number.parseFloat(fontSize) : 0),
  };
}

/**
 * Whether a hit is in the page and yet not to be seen, because a label shows only its first words or a
 * command its first lines. What a box scrolls can be reached, so that is not cut off.
 */
function isCutOff(range: Range, line: Element, boxes: Map<Element, Box>): boolean {
  let hit = range.getBoundingClientRect();
  let element = range.endContainer.parentElement;
  for (; element !== null && element !== line; element = element.parentElement) {
    const box = boxes.get(element) ?? boxOf(element);
    boxes.set(element, box);
    const { edge, end } = box;
    const middle = hit.top + hit.height / 2;
    if (box.scrolls) hit = edge;
    else if (box.cuts && (hit.right > end + 1 || middle < edge.top || middle > edge.bottom))
      return true;
  }
  return false;
}

// The line of the chat, or the command in a group of them, that something belongs to.
const placeOf = (element: Element | null) => element?.closest(entryOf) ?? element?.closest(lineOf);
const idOf = (place: Element) =>
  place.getAttribute("data-work-entry-id") ?? place.getAttribute("data-timeline-row-id") ?? "";

// The first hit in view of each place in a line. An output can hold thousands, so the rest is not
// looked at, and each box around them only once.
function firstInView(line: Element, ranges: readonly Range[]): ReadonlyMap<Element, Range> {
  const boxes = new Map<Element, Box>();
  const seen = new Map<Element, Range>();
  let parent: Element | null = null;
  let place = line;
  for (const range of ranges) {
    if (range.startContainer.parentElement !== parent) {
      parent = range.startContainer.parentElement;
      place = placeOf(parent) ?? line;
    }
    if (!seen.has(place) && !isCutOff(range, line, boxes)) seen.set(place, range);
  }
  return seen;
}

// Opens each fold of a line that hides a hit, once: what the person closes stays closed. In a fold
// there can be another one, such as the rest of a long command.
function openFolds(line: Element, seen: readonly Element[], opened: Set<string>) {
  const count = new Map<Element, number>();
  for (const fold of line.querySelectorAll<HTMLElement>(folds)) {
    const place = placeOf(fold);
    if (!place) continue;
    const at = count.get(place) ?? 0;
    count.set(place, at + 1);
    const id = `${idOf(place)} ${at}`;
    if (fold.ariaExpanded === "true" || opened.has(id)) continue;
    if (seen.some((one) => place.contains(one))) continue;
    opened.add(id);
    fold.click();
  }
}

// Brings the first hit of a place into view inside that place, once.
function showHit(range: Range, place: Element, container: HTMLElement, shown: Set<string>) {
  if (shown.has(idOf(place))) return;
  const wasHidden = revealFolded(range, container);
  if (place.matches(entryOf)) scrollInside(place, range);
  if (!wasHidden) shown.add(idOf(place));
}

/**
 * Marks `query` in every line of `container`, also in lines that come later. Where no hit can be seen,
 * each fold is opened once, because the hit is in it. One that the person closes stays closed.
 */
export function markWords(container: HTMLElement, query: string): () => void {
  const marks = new Highlight();
  CSS.highlights.set(name, marks);
  const opened = new Set<string>();
  const shown = new Set<string>();
  let frame: number | null = null;
  const paint = () => {
    frame = null;
    marks.clear();
    for (const line of container.querySelectorAll(lineOf)) {
      const ranges = query === "" ? [] : rangesIn(line, query);
      for (const range of ranges) if (marks.size < mostMarks) marks.add(range);
      const seen = firstInView(line, ranges);
      for (const [place, range] of seen) showHit(range, place, container, shown);
      openFolds(line, [...seen.keys()], opened);
    }
  };
  const observer = new MutationObserver(() => {
    frame ??= requestAnimationFrame(paint);
  });
  observer.observe(container, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["hidden", "aria-expanded", "data-timeline-row-id"],
  });
  paint();
  return () => {
    observer.disconnect();
    if (frame !== null) cancelAnimationFrame(frame);
    CSS.highlights.delete(name);
  };
}
