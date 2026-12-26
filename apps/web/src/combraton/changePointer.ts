// Which lines of a change the mouse went over. The app's own view draws them where only the path of
// an event reaches.
import type { SelectedLineRange } from "@pierre/diffs";

/** A line under the mouse, with the box that its file is drawn in. */
export interface PointedLine {
  readonly box: Element;
  readonly number: number;
  readonly side: "additions" | "deletions";
}

/** The line at an event, also at its number. `null` at a button, a comment or a heading. */
export function lineAt(event: Event): PointedLine | null {
  let line: Omit<PointedLine, "box"> | null = null;
  for (const part of event.composedPath()) {
    if (part instanceof ShadowRoot && line !== null) return { ...line, box: part.host };
    if (!(part instanceof HTMLElement)) continue;
    if (part.matches("button, [data-diff-comment-annotation]")) return null;
    const number = part.dataset["line"] ?? part.dataset["columnNumber"];
    if (line !== null || number === undefined) continue;
    const side = part.dataset["lineType"] === "change-deletion" ? "deletions" : "additions";
    line = { number: Number.parseInt(number, 10), side };
  }
  return null;
}

/** The lines from one to the other, or `null` when the person marked words in a line to copy them. */
export function rangeBetween(from: PointedLine | null, to: PointedLine): SelectedLineRange | null {
  if (from === null || from.box !== to.box) return null;
  const isOne = from.number === to.number && from.side === to.side;
  if (isOne && (window.getSelection()?.toString() ?? "") !== "") return null;
  return { start: from.number, side: from.side, end: to.number, endSide: to.side };
}
