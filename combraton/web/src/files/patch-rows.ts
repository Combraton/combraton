// The change of one file as rows to draw, from the text that git gives.

/** One line of a change. `number` is its place in the file before for a line that went, else now. */
export interface PatchLine {
  /** The same line has the same key in the next change of this file, so that it stays on the page. */
  readonly key: string;
  readonly sign: "+" | "-" | " ";
  readonly number: number;
  readonly text: string;
}

/** Lines that stand together in the file. */
export interface PatchPlace {
  /** Where it began in the file before. That number stays while the file changes further. */
  readonly start: number;
  readonly lines: readonly PatchLine[];
}

const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/** Reads the changed places of a patch of one file, in their order. */
export function placesOf(patch: string): readonly PatchPlace[] {
  const places: { start: number; lines: PatchLine[] }[] = [];
  // A line that came has no number that stays. Its text does, and which one of those it is.
  const seen = new Map<string, number>();
  let [before, now] = [0, 0];
  for (const line of patch.split("\n")) {
    const at = head.exec(line);
    if (at) {
      [before, now] = [Number(at[1]), Number(at[2])];
      places.push({ start: before, lines: [] });
      continue;
    }
    const lines = places.at(-1)?.lines;
    const [sign, text] = [line[0], line.slice(1)];
    // Before the first place stands the head of the file, and "\" says that the last line has no end.
    if (lines === undefined || (sign !== "+" && sign !== "-" && sign !== " ")) continue;
    if (sign === "+") {
      const count = (seen.get(text) ?? 0) + 1;
      seen.set(text, count);
      lines.push({ key: `+${count} ${text}`, sign, number: now, text });
    } else {
      lines.push({ key: `${before}`, sign, number: sign === "-" ? before : now, text });
      before += 1;
    }
    if (sign !== "-") now += 1;
  }
  return places;
}
