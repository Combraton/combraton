// What the person said in a run, in its order. Every agent that works after it is told.
import type { RequestAnswer } from "@combraton/drawing/views";
import type { Step } from "@combraton/drawing";

import type { SaidBefore } from "./runs.ts";
import type { PersonSaid } from "./slot.ts";

/** Words of the person, which every agent that works after them is told. */
export interface Said extends SaidBefore {
  /** Those of the steps in `to` that have not been done since. */
  readonly waiting: readonly string[];
}

/** All words with new ones at the end, said to these steps. */
export const withWords = (
  before: readonly Said[],
  words: PersonSaid,
  to: readonly string[],
): readonly Said[] =>
  words.text.trim() === "" ? before : [...before, { ...words, to, waiting: to }];

/** The words after a round of a step is done: it has followed those that were said to it. */
export const afterDone = (before: readonly Said[], stepId: string): readonly Said[] =>
  before.map((said) => ({ ...said, waiting: said.waiting.filter((id) => id !== stepId) }));

/** What the person chose at a question. A note with which they send the work back is said to a step. */
export const chosenAt = (step: Step | undefined, answer: RequestAnswer): PersonSaid =>
  step?.kind === "question" && answer.kind === "choose"
    ? { text: step.answers[answer.index]?.say ?? "", asked: step.question }
    : { text: "" };
