// Which line of a difference the person means with a click on it.
import type { AnnotationSide, SelectedLineRange } from "@pierre/diffs";

/** The clicked line, or `null` when the person marked words in it, to copy them. */
export function rangeOfClick(line: {
  readonly lineNumber: number;
  /** A file that is shown without a difference has only one side. */
  readonly annotationSide?: AnnotationSide;
}): SelectedLineRange | null {
  if ((window.getSelection()?.toString() ?? "") !== "") return null;
  const { lineNumber, annotationSide: side = "additions" } = line;
  return { start: lineNumber, end: lineNumber, side, endSide: side };
}
