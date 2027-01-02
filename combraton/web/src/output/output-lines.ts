// Which lines of an output are on the screen, and what is said about the others.
import { keysHidden } from "@combraton/drawing";
import type { LastLines, StepDetails } from "@combraton/drawing/views";

import { failingLine } from "../step/output.ts";

type Command = NonNullable<StepDetails["command"]>;

// So few lines are shown whole. Of more, only the end is, which is where programs say what failed.
const fewLines = 40;
const endLines = 20;

/** The lines of a text. An empty text has none, and an empty end is no line. */
export function linesOf(text: string): readonly string[] {
  const end = text.trimEnd();
  return end === "" ? [] : end.split("\n");
}

const counted = (count: number): string => (count === 1 ? "1 line" : `${count} lines`);

/** What stands beside the title while the command works. */
export const liveWords = ({ text, isCut }: LastLines): string => {
  const words = counted(linesOf(text).length);
  return isCut ? `The last ${words}` : words;
};

/** The part of an ended output that is on the screen. */
export interface ShownOutput {
  readonly lines: readonly string[];
  /** The place of the failing line in `lines`, or `null` when none is marked or it is further up. */
  readonly failingAt: number | null;
  /** How much of the output this is. `null` when nobody can say. */
  readonly words: string | null;
  readonly hasMore: boolean;
  /** Whether the failing line is in what is not shown. */
  readonly failsAbove: boolean;
}

// The failing line stands at the top with one line before it, so that nobody has to look for it.
function firstShown(count: number, failing: number | null): number {
  if (failing !== null) return failing <= 3 ? 0 : failing - 1;
  return count <= fewLines ? 0 : count - endLines;
}

/** What to show of a command that has ended, without any key. With `isAll`, everything saved. */
export function shownOutput({ exitCode, output, lastLines }: Command, isAll: boolean): ShownOutput {
  const failingIn = (lines: readonly string[]) =>
    exitCode === 0 ? null : failingLine(lines.join("\n"));
  const isCut = lastLines?.isCut ?? false;
  if (isAll) {
    // Where nothing was cut, the last lines are all of them, as a terminal shows them.
    const lines = linesOf(lastLines && !isCut ? lastLines.text : keysHidden(output));
    const words = lastLines ? `${counted(lines.length)}${isCut ? " were saved" : ""}` : null;
    return { lines, failingAt: failingIn(lines), words, hasMore: false, failsAbove: false };
  }
  const known = linesOf(lastLines?.text ?? keysHidden(output));
  const failing = failingIn(known);
  const from = firstShown(known.length, failing);
  const lines = known.slice(from);
  const last = `The last ${counted(lines.length)}`;
  const whole =
    from === 0 ? counted(known.length) : `The last ${lines.length} of ${known.length} lines`;
  return {
    lines,
    failingAt: failing === null ? null : failing - from,
    words: lastLines === undefined || known.length === 0 ? null : isCut ? last : whole,
    hasMore: from > 0 || isCut,
    failsAbove: isCut && failing === null && failingIn(linesOf(keysHidden(output))) !== null,
  };
}
