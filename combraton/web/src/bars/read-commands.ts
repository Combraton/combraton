// Which commands of a drawing were read. What counts is that every line of a command was in clear sight
// once, also one after the other. Nothing here knows the page.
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

/** What was seen of each command so far. Another text of the same step is another command. */
export type Seen = ReadonlyMap<string, readonly Line[]>;

const keyOf = ({ stepId, text }: Command) => JSON.stringify([stepId, text]);
const isSeen = ({ start, end }: Line) => start && end;
const isRead = (lines: readonly Line[] = []) => lines.length > 0 && lines.every(isSeen);

/** Every command that Run starts, in the order of the drawing. */
export const commandsOf = (
  workflow: Workflow,
  values: Readonly<Record<string, string>>,
): readonly Command[] =>
  workflow.steps.flatMap((step) =>
    step.kind === "check" && step.command.trim() !== ""
      ? [{ stepId: step.id, text: filled(step.command, workflow, values) }]
      : [],
  );

/**
 * Adds what is in clear sight now. A command that is not read to its end begins anew when its lines
 * are broken otherwise. It gives the same `seen` back when there is nothing new.
 */
export function withSight(seen: Seen, command: Command, now: readonly Line[]): Seen {
  const before = seen.get(keyOf(command)) ?? [];
  if (isRead(before)) return seen;
  const isSame =
    before.length === now.length &&
    now.every(({ share }, at) => Math.abs(share - (before[at]?.share ?? 0)) < 0.003);
  if (!isSame) return new Map(seen).set(keyOf(command), now);
  const isNew = now.some(
    ({ start, end }, at) => (start && !before[at]?.start) || (end && !before[at]?.end),
  );
  if (!isNew) return seen;
  const both = now.map(({ share, start, end }, at) => ({
    share,
    start: start || before[at]?.start === true,
    end: end || before[at]?.end === true,
  }));
  return new Map(seen).set(keyOf(command), both);
}

/** The commands of which somebody has not seen every line yet. */
export const unreadOf = (commands: readonly Command[], seen: Seen): readonly Command[] =>
  commands.filter((command) => !isRead(seen.get(keyOf(command))));

/** Where a command that is not read goes on: at its first line that was not seen. */
export function nextSpot(command: Command, seen: Seen): Spot {
  const lines = seen.get(keyOf(command)) ?? [];
  const line = Math.max(
    0,
    lines.findIndex((one) => !isSeen(one)),
  );
  return { line, side: lines[line]?.start ? "end" : "start" };
}
