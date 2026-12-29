// The lines of a change, one after the other as they stand on the screen, for the keyboard and for
// what a screen reader hears.
import { showSigns } from "@combraton/drawing";
import type { FileDiffMetadata, SelectedLineRange } from "@pierre/diffs";

import { buildDiffReviewLines, getDiffReviewSelectionPoint } from "../reviewCommentContext";

/** A file of a change, as the app's own view knows it. */
export interface ChangedFile {
  readonly fileKey: string;
  readonly filePath: string;
  readonly fileDiff: FileDiffMetadata;
}

/** The lines that are marked, with the file that they are in. The person moves the end. */
export interface Marked {
  readonly id: string;
  readonly range: SelectedLineRange;
}

type Side = "additions" | "deletions";
interface Line {
  readonly number: number;
  readonly side: Side;
  readonly words: string;
}

const hows = { add: "added", delete: "removed", context: "not changed" };
const known = new WeakMap<FileDiffMetadata, readonly Line[]>();

// A long file is read once, and only when somebody moves in it.
function linesIn(file: FileDiffMetadata): readonly Line[] {
  const before = known.get(file);
  if (before) return before;
  const lines = buildDiffReviewLines(file, !file.isPartial).flatMap((line) => {
    const point = getDiffReviewSelectionPoint(line);
    if (point === null) return [];
    const text = line.content.trim() === "" ? "empty" : line.content;
    const words = `${hows[line.change]}: ${text}`;
    return [{ number: point.lineNumber, side: point.side as Side, words }];
  });
  known.set(file, lines);
  return lines;
}

const at = (lines: readonly Line[], number: number, side: string | undefined) =>
  lines.findIndex((line) => line.number === number && line.side === (side ?? "additions"));

const endOf = (lines: readonly Line[], { end, side, endSide }: SelectedLineRange) =>
  at(lines, end, endSide ?? side);

const only = (id: string, { number, side }: Line): Marked => ({
  id,
  range: { start: number, side, end: number, endSide: side },
});

/** The first line of the file, or of the next one that has any. */
export function firstLine(files: readonly ChangedFile[], fileKey: string | null): Marked | null {
  const from = Math.max(
    0,
    files.findIndex((file) => file.fileKey === fileKey),
  );
  for (const file of [...files.slice(from), ...files]) {
    const [line] = linesIn(file.fileDiff);
    if (line) return only(file.fileKey, line);
  }
  return null;
}

/** The keys that move the marked line. */
export type MoveKey = "ArrowUp" | "ArrowDown" | "Home" | "End";

/** What is marked after a key. With `isMore` it grows or shrinks, and stays in its file. */
export function moved(
  files: readonly ChangedFile[],
  marked: Marked,
  key: MoveKey,
  isMore: boolean,
): Marked {
  const fileAt = files.findIndex(({ fileKey }) => fileKey === marked.id);
  const file = files[fileAt];
  if (!file) return marked;
  const lines = linesIn(file.fileDiff);
  const step = key === "ArrowUp" ? -1 : 1;
  const next =
    key === "Home" ? 0 : key === "End" ? lines.length - 1 : endOf(lines, marked.range) + step;
  const line = lines[next];
  if (line) {
    if (!isMore) return only(marked.id, line);
    return { id: marked.id, range: { ...marked.range, end: line.number, endSide: line.side } };
  }
  if (isMore) return marked;
  const others = step === 1 ? files.slice(fileAt + 1) : files.slice(0, fileAt).toReversed();
  for (const other of others) {
    const found = linesIn(other.fileDiff).at(step === 1 ? 0 : -1);
    if (found) return only(other.fileKey, found);
  }
  return marked;
}

/** What a screen reader hears of the marked lines: the file, and the line at the end of them. */
export function inWords(files: readonly ChangedFile[], { id, range }: Marked): string {
  const file = files.find(({ fileKey }) => fileKey === id);
  if (!file) return "";
  const lines = linesIn(file.fileDiff);
  const end = endOf(lines, range);
  const line = lines[end];
  if (!line) return "";
  const count = Math.abs(end - at(lines, range.start, range.side)) + 1;
  const many = count === 1 ? "" : `${count} lines marked, `;
  return `${showSigns(file.filePath)}, ${many}line ${line.number}, ${line.words}`;
}
