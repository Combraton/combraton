// The change of one file as rows to draw, from the text that git gives.

/** One line of a change. `number` is its place in the file before for a line that went, else now. */
export interface PatchLine {
  /** The same line has the same key in the next change of this file, so that it stays on the page. */
  readonly key: string;
  readonly sign: "+" | "-" | " ";
  readonly number: number;
  readonly text: string;
  /** What ends the line. Only the last one of a file can have nothing there. */
  readonly end: "\n" | "\r\n" | "";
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
  // A file that became a link has two parts, each with a head whose lines have the same signs.
  let isHead = true;
  for (const line of patch.split("\n")) {
    if (line.startsWith("diff --git ")) isHead = true;
    const at = head.exec(line);
    if (at) {
      [before, now] = [Number(at[1]), Number(at[2])];
      places.push({ start: before, lines: [] });
      isHead = false;
      continue;
    }
    const lines = isHead ? undefined : places.at(-1)?.lines;
    const [sign, whole] = [line[0], line.slice(1)];
    const last = lines?.at(-1);
    // "\" says that the line before it has no end.
    if (lines && last && sign === "\\") {
      lines[lines.length - 1] = { ...last, text: last.text + last.end.slice(0, -1), end: "" };
    }
    if (lines === undefined || (sign !== "+" && sign !== "-" && sign !== " ")) continue;
    const isWindows = whole.endsWith("\r");
    const ended = {
      text: isWindows ? whole.slice(0, -1) : whole,
      end: isWindows ? "\r\n" : "\n",
    } as const;
    if (sign === "+") {
      const count = (seen.get(whole) ?? 0) + 1;
      seen.set(whole, count);
      lines.push({ key: `+${count} ${whole}`, sign, number: now, ...ended });
    } else {
      lines.push({ key: `${before}`, sign, number: sign === "-" ? before : now, ...ended });
      before += 1;
    }
    if (sign !== "-") now += 1;
  }
  return places;
}

/** What nobody sees in the lines: that only the end of one changed, or that they end differently. */
export function endsWords(places: readonly PatchPlace[]): string {
  const isOnlyEnd = places.some(({ lines }) => {
    const came = new Map(
      lines.filter(({ sign }) => sign === "+").map(({ text, end }) => [text, end]),
    );
    return lines.some(
      ({ sign, text, end }) => sign === "-" && came.has(text) && came.get(text) !== end,
    );
  });
  if (isOnlyEnd) return "In some lines, only the line end changed.";
  const ends = new Set(places.flatMap(({ lines }) => lines.map(({ end }) => end)));
  const isMixed = ends.has("\n") && ends.has("\r\n");
  return isMixed ? "These lines do not all end in the same way." : "";
}
