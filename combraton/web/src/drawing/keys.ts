// Moving from card to card with the keyboard.
import type { Box } from "./geometry.ts";

/**
 * The cards as they are seen, row by row. What stands beside the first card of a row belongs to that
 * row. Only so much of a high card counts, so that it does not swallow the row below.
 */
export function rowsSeen(
  cards: ReadonlyMap<string, Box>,
  counts: number,
): readonly (readonly string[])[] {
  const rows: { readonly bottom: number; readonly all: [string, Box][] }[] = [];
  for (const card of [...cards].toSorted(([, one], [, other]) => one.top - other.top)) {
    const [, { top, bottom }] = card;
    const end = Math.min(bottom, top + counts);
    const row = rows.at(-1);
    if (row && (top + end) / 2 < row.bottom) row.all.push(card);
    else rows.push({ bottom: end, all: [card] });
  }
  return rows.map(({ all }) =>
    all.toSorted(([, one], [, other]) => one.left - other.left).map(([id]) => id),
  );
}

/** The card an arrow key leads to, or `null` for another key or at the edge of the drawing. */
export function nextCard(
  rows: readonly (readonly string[])[],
  current: string,
  key: string,
  /** Where the middle of a card is from left to right. Up and down then lead to the nearest one. */
  middleOf?: (id: string) => number,
): string | null {
  const row = rows.findIndex((ids) => ids.includes(current));
  const ids = rows[row];
  if (!ids) return null;
  const column = ids.indexOf(current);
  const inRow = (target: number) => {
    const found = rows[target];
    if (!found || !middleOf) return found?.[Math.min(column, found.length - 1)] ?? null;
    const away = (id: string) => Math.abs(middleOf(id) - middleOf(current));
    return found.toSorted((one, other) => away(one) - away(other))[0] ?? null;
  };
  switch (key) {
    case "ArrowUp":
      return inRow(row - 1);
    case "ArrowDown":
      return inRow(row + 1);
    case "ArrowLeft":
      return ids[column - 1] ?? null;
    case "ArrowRight":
      return ids[column + 1] ?? null;
    case "Home":
      return rows[0]?.[0] ?? null;
    case "End":
      return rows.at(-1)?.at(-1) ?? null;
    default:
      return null;
  }
}
