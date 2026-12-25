// Which commands of a drawing were read. What counts is that the first and the last line of a command
// were in clear sight once, also one after the other. Nothing here knows the page.
import type { Workflow } from "@combraton/drawing";

import { filled } from "../drawing/words.ts";

/** A command that Run starts, with the answers of the person in it. */
export interface Command {
  readonly stepId: string;
  readonly text: string;
}

/** The first and the last line of a command. */
export interface Ends {
  readonly first: boolean;
  readonly last: boolean;
}

/** What was seen of each command so far. Another text of the same step is another command. */
export type Seen = ReadonlyMap<string, Ends>;

const keyOf = ({ stepId, text }: Command) => JSON.stringify([stepId, text]);
const nothing: Ends = { first: false, last: false };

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

/** Adds what is in clear sight now. It gives the same `seen` back when that is nothing new. */
export function withSight(seen: Seen, command: Command, now: Ends): Seen {
  const before = seen.get(keyOf(command)) ?? nothing;
  const after = { first: before.first || now.first, last: before.last || now.last };
  if (after.first === before.first && after.last === before.last) return seen;
  return new Map(seen).set(keyOf(command), after);
}

/** The commands that nobody has read to the end yet. */
export const unreadOf = (commands: readonly Command[], seen: Seen): readonly Command[] =>
  commands.filter((command) => {
    const { first, last } = seen.get(keyOf(command)) ?? nothing;
    return !first || !last;
  });

/** The line to show next of a command that is not read: its first, and after that its last. */
export const nextEnd = (command: Command, seen: Seen): keyof Ends =>
  seen.get(keyOf(command))?.first ? "last" : "first";
