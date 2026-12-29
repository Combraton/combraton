// A command can also be read in the field where it is typed, as long as the field shows all of it.
import type { Box } from "../drawing/geometry.ts";

/** Whether a text on the page is a field to type in. */
export const isField = (text: Element): text is HTMLTextAreaElement =>
  text instanceof HTMLTextAreaElement;

/** Whether nothing of what is typed is scrolled away, because it is long or the field was made small. */
export const showsAll = ({
  scrollHeight,
  clientHeight,
  scrollWidth,
  clientWidth,
}: HTMLTextAreaElement): boolean =>
  scrollHeight <= clientHeight + 1 && scrollWidth <= clientWidth + 1;

/** What can be read there, or `null` in a field that hides a part of it. */
export function textOf(place: Element): string | null {
  if (!isField(place)) return place.textContent;
  return showsAll(place) ? place.value : null;
}

/** The lines of a field. The browser tells no more than how high one is, so each is as wide as the field. */
export function linesOfField(field: HTMLTextAreaElement): readonly Box[] {
  const { lineHeight, paddingTop, paddingBottom } = getComputedStyle(field);
  const { left, right, top } = field.getBoundingClientRect();
  const from = top + field.clientTop + Number.parseFloat(paddingTop);
  const all = field.clientHeight - Number.parseFloat(paddingTop) - Number.parseFloat(paddingBottom);
  const count = Math.max(1, Math.round(all / Number.parseFloat(lineHeight)));
  return Array.from({ length: count }, (_, line) => ({
    left,
    right,
    top: from + (line * all) / count,
    bottom: from + ((line + 1) * all) / count,
  }));
}
