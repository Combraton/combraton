// A command can also be read in the field where it is typed, as long as the field shows all of it, each
// line as one line. A browser breaks a long one after a hyphen too, and "-- --reporter=x" would then
// read as another command. No field can be kept from that, so there it does not count.
import type { Box } from "../drawing/geometry.ts";

/** Whether a text on the page is a field to type in. */
export const isField = (text: Element): text is HTMLTextAreaElement =>
  text instanceof HTMLTextAreaElement;

// How high the air above the text of a field is, the air below it, and one line of it.
function sizesOf(field: HTMLTextAreaElement) {
  const { lineHeight, paddingTop, paddingBottom } = getComputedStyle(field);
  const [line, above, below] = [lineHeight, paddingTop, paddingBottom].map(Number.parseFloat);
  return { line: line ?? 0, above: above ?? 0, below: below ?? 0 };
}

// A field that somebody made higher than its text has more lines than the text too. It does not count
// then, which is only careful: the command stands below it.
function hasBrokenLine(field: HTMLTextAreaElement): boolean {
  const { line, above, below } = sizesOf(field);
  const lines = Math.round((field.scrollHeight - above - below) / line);
  return lines !== field.value.split("\n").length;
}

/**
 * Whether everything that is typed can be read there: nothing is scrolled away, because it is long or
 * the field was made small, and no line is broken.
 */
export function showsAll(field: HTMLTextAreaElement): boolean {
  const { scrollHeight, clientHeight, scrollWidth, clientWidth } = field;
  if (scrollHeight > clientHeight + 1 || scrollWidth > clientWidth + 1) return false;
  return !hasBrokenLine(field);
}

/** What can be read there, or `null` in a field that hides a part of it or breaks a line. */
export function textOf(place: Element): string | null {
  if (!isField(place)) return place.textContent;
  return showsAll(place) ? place.value : null;
}

/** The lines of a field. The browser tells no more than how high one is, so each is as wide as the field. */
export function linesOfField(field: HTMLTextAreaElement): readonly Box[] {
  const { line: high, above, below } = sizesOf(field);
  const { left, right, top } = field.getBoundingClientRect();
  const from = top + field.clientTop + above;
  const all = field.clientHeight - above - below;
  const count = Math.max(1, Math.round(all / high));
  return Array.from({ length: count }, (_, line) => ({
    left,
    right,
    top: from + (line * all) / count,
    bottom: from + ((line + 1) * all) / count,
  }));
}
