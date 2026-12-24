// Moving from card to card with the keyboard.

/** The card an arrow key leads to, or `null` for another key or at the edge of the drawing. */
export function nextCard(
  rows: readonly (readonly string[])[],
  current: string,
  key: string,
): string | null {
  const row = rows.findIndex((ids) => ids.includes(current));
  const ids = rows[row];
  if (!ids) return null;
  const column = ids.indexOf(current);
  const inRow = (target: number) => {
    const found = rows[target];
    return found?.[Math.min(column, found.length - 1)] ?? null;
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
