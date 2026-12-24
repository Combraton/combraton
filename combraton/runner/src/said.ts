// What the person said in a run, in its order. Every agent that works after it is told.
import type { RequestAnswer } from "@combraton/drawing/views";
import type { Step } from "@combraton/drawing";

import type { SaidBefore } from "./runs.ts";

/** All words with new ones at the end, said to these steps. */
export const withWords = (
  before: readonly SaidBefore[],
  words: Omit<SaidBefore, "to">,
  to: readonly string[],
): readonly SaidBefore[] => (words.text.trim() === "" ? before : [...before, { ...words, to }]);

/** What the person chose at a question. A note with which they send the work back is said to a step. */
export const chosenAt = (step: Step | undefined, answer: RequestAnswer): Omit<SaidBefore, "to"> =>
  step?.kind === "question" && answer.kind === "choose"
    ? { text: step.answers[answer.index]?.say ?? "", asked: step.question, answerOf: step.id }
    : { text: "" };
