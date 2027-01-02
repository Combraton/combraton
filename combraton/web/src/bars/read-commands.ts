// Which commands of a drawing were read. What counts is that every line of a command was in clear sight
// for a while, also one after the other. Nothing here knows the page.
import type { Workflow } from "@combraton/drawing";

import { filled } from "../drawing/words.ts";

/** A command that Run starts, with the answers of the person in it. */
export interface Command {
  readonly stepId: string;
  readonly text: string;
}

/** One line of a command as the screen breaks it, and whether its two sides were in clear sight. */
export interface Line {
  /** How wide it is, as a part of the widest one. It tells whether the lines are still the same. */
  readonly share: number;
  readonly start: boolean;
  readonly end: boolean;
}

/** The place in a command to show next: a line, and which side of it where not all of it fits. */
export interface Spot {
  readonly line: number;
  readonly side: "start" | "end";
}

/** How long a line stands in clear sight, in one go, before it counts as read. A double click is faster. */
const readingTime = 1000;

/** The most that counts between two looks. On a page that hangs a text can stand there and not be painted. */
const longestStep = 300;

/** The time in which a page was looked at, and when the last look was. Both in milliseconds. */
export interface ReadingClock {
  readonly time: number;
  readonly lookedAt: number;
}

/** The clock after a look at the time `now`. After a long step it goes on, only not by all of it. */
export const lookAt = ({ time, lookedAt }: ReadingClock, now: number): ReadingClock => ({
  time: time + Math.min(now - lookedAt, longestStep),
  lookedAt: now,
});

/** One side of a line: read, in clear sight since then by the reading clock, or neither. */
type Side = "read" | number | null;

/** A line and what was seen of it so far. */
interface SeenLine {
  readonly share: number;
  readonly start: Side;
  readonly end: Side;
}

/** What was seen of each command so far. Another text of the same step is another command. */
export type Seen = ReadonlyMap<string, readonly SeenLine[]>;

const keyOf = ({ stepId, text }: Command) => JSON.stringify([stepId, text]);
const isSeen = ({ start, end }: SeenLine) => start === "read" && end === "read";
const isInSight = ({ start, end }: SeenLine) => start !== null && end !== null;

/** Every command that Run can start, in the order of the drawing. `steps` are those that can run. */
export const commandsOf = (
  workflow: Workflow,
  values: Readonly<Record<string, string>>,
  steps?: ReadonlySet<string>,
): readonly Command[] =>
  workflow.steps.flatMap((step) =>
    step.kind === "check" && step.command.trim() !== "" && steps?.has(step.id) !== false
      ? [{ stepId: step.id, text: filled(step.command, workflow, values) }]
      : [],
  );

// What is read stays read. What is out of sight for a moment begins anew.
function sideAt(before: Side, isClear: boolean, at: number): Side {
  if (before === "read") return before;
  if (!isClear) return null;
  if (before === null) return at;
  return at - before >= readingTime ? "read" : before;
}

// Lines that are broken otherwise than before begin anew too.
function linesAt(before: readonly SeenLine[], now: readonly Line[], at: number) {
  const isSame =
    before.length === now.length &&
    now.every(({ share }, line) => Math.abs(share - (before[line]?.share ?? 0)) < 0.003);
  return now.map(({ share, start, end }, line): SeenLine => {
    const old = isSame ? before[line] : undefined;
    return {
      share: old?.share ?? share,
      start: sideAt(old?.start ?? null, start, at),
      end: sideAt(old?.end ?? null, end, at),
    };
  });
}

const areSame = (one: readonly SeenLine[], other: readonly SeenLine[]) =>
  one.length === other.length &&
  one.every(({ start, end }, line) => start === other[line]?.start && end === other[line]?.end);

/**
 * What was seen once the page was looked at, at the time `at` of the reading clock. `sight` has the
 * lines of each command that is on the page now. What was seen of any other text is out of sight. It
 * gives the same `seen` back when there is nothing new.
 */
export function withSight(
  seen: Seen,
  sight: readonly (readonly [Command, readonly Line[]])[],
  at: number,
): Seen {
  const now = new Map(sight.map(([command, lines]) => [keyOf(command), lines]));
  let next: Map<string, readonly SeenLine[]> | null = null;
  for (const key of new Set([...seen.keys(), ...now.keys()])) {
    const before = seen.get(key) ?? [];
    if (before.length > 0 && before.every(isSeen)) continue;
    const away = before.map(({ share }) => ({ share, start: false, end: false }));
    const lines = linesAt(before, now.get(key) ?? away, at);
    if (!areSame(before, lines)) next = (next ?? new Map(seen)).set(key, lines);
  }
  return next ?? seen;
}

const without = (
  commands: readonly Command[],
  seen: Seen,
  counts: (line: SeenLine) => boolean,
): readonly Command[] =>
  commands.filter((command) => {
    const lines = seen.get(keyOf(command)) ?? [];
    return lines.length === 0 || !lines.every(counts);
  });

/** Only the commands of which somebody has read every line. */
export const onlyRead = (seen: Seen): Seen =>
  new Map([...seen].filter(([, lines]) => lines.length > 0 && lines.every(isSeen)));

/** The commands of which somebody has not read every line yet. */
export const unreadOf = (commands: readonly Command[], seen: Seen) =>
  without(commands, seen, isSeen);

/** Those of them that are not in clear sight now either, so that somebody has to be led there. */
export const outOfSight = (commands: readonly Command[], seen: Seen) =>
  without(commands, seen, isInSight);

/** Whether a line is in clear sight and not read yet, so that only time is missing. */
export const isBeingRead = (seen: Seen): boolean =>
  [...seen.values()].some((lines) =>
    lines.some(({ start, end }) => typeof start === "number" || typeof end === "number"),
  );

/** Where a command that is not read goes on: at its first line that was not seen. */
export function nextSpot(command: Command, seen: Seen): Spot {
  const lines = seen.get(keyOf(command)) ?? [];
  const line = Math.max(
    0,
    lines.findIndex((one) => !isSeen(one)),
  );
  return { line, side: lines[line]?.start === "read" ? "end" : "start" };
}
