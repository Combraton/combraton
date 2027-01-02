// What the person changed of what one step is given on a second path.
import type { GivenChange } from "@combraton/drawing/views";

import type { RunInput } from "./runs.ts";

/** What the person changed for this step. Nothing for every other step of the path. */
const changesFor = ({ given }: Pick<RunInput, "given">, stepId: string): readonly GivenChange[] =>
  given?.stepId === stepId ? given.changes : [];

/** The person's own words for a part, `null` when they left it out, and nothing when it stayed. */
export type NewText = string | null | undefined;

/** What the person made of each part. For a hand-off only `hand-offs.ts` asks, which says it to all. */
export function newTexts(input: RunInput, stepId: string) {
  const changes = changesFor(input, stepId);
  const of = (part: "brief" | "goal"): NewText => changes.find((one) => one.part === part)?.text;
  const ofHandOff = (from: string): NewText =>
    changes.find((one) => one.part === "handOff" && one.stepId === from)?.text;
  return { goal: of("goal"), brief: of("brief"), handOff: ofHandOff };
}

/** The ids of the notes from memory that the person left out for this step. */
export const notesLeftOut = (input: Pick<RunInput, "given">, stepId: string): readonly string[] =>
  changesFor(input, stepId).flatMap((one) => (one.part === "memory" ? [one.memoryId] : []));
