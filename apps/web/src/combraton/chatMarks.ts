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

/**
 * Whether a hit is in the page and yet not to be seen, because a label shows only its first words or a
 * command its first lines. What a box scrolls can be reached, so that is not cut off.
 */
function isCutOff(range: Range, line: Element): boolean {
  let hit = range.getBoundingClientRect();
  for (let box = range.endContainer.parentElement; box !== null && box !== line;) {
    const { overflowX, overflowY, textOverflow, fontSize } = getComputedStyle(box);
    const edge = box.getBoundingClientRect();
    if (/auto|scroll/.test(`${overflowX} ${overflowY}`)) hit = edge;
    else if (/hidden|clip/.test(`${overflowX} ${overflowY}`)) {
      // Three dots stand over the last letters that would still have room.
      const dots = textOverflow === "ellipsis" && box.scrollWidth > box.clientWidth;
      const end = edge.right - (dots ? Number.parseFloat(fontSize) : 0);
      const middle = hit.top + hit.height / 2;
      if (hit.right > end + 1 || middle < edge.top || middle > edge.bottom) return true;
    }
    box = box.parentElement;
  }
  return false;
}

// The line of the chat, or the command in a group of them, that something belongs to.
const placeOf = (element: Element | null) => element?.closest(entryOf) ?? element?.closest(lineOf);
const idOf = (place: Element) =>
  place.getAttribute("data-work-entry-id") ?? place.getAttribute("data-timeline-row-id") ?? "";

// Opens each fold of a line that hides a hit, once: what the person closes stays closed. In a fold
// there can be another one, such as the rest of a long command.
function openFolds(line: Element, seen: readonly Range[], opened: Set<string>) {
  const count = new Map<Element, number>();
  for (const fold of line.querySelectorAll<HTMLElement>(folds)) {
    const place = placeOf(fold);
    if (!place) continue;
    const at = count.get(place) ?? 0;
    count.set(place, at + 1);
    const id = `${idOf(place)} ${at}`;
    if (fold.ariaExpanded === "true" || opened.has(id)) continue;
    if (seen.some((range) => place.contains(range.startContainer))) continue;
    opened.add(id);
    fold.click();
  }
}

// Brings the first hit of a line into view inside that line, once.
function showHit(range: Range, container: HTMLElement, shown: Set<string>) {
  const place = placeOf(range.startContainer.parentElement);
  if (!place || shown.has(idOf(place))) return;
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
      const seen = ranges.filter((range) => !isCutOff(range, line));
      for (const range of seen) showHit(range, container, shown);
      openFolds(line, seen, opened);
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
