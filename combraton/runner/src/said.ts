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

/**
 * What the person answered to a question: the words of their choice, or their own. A note with which
 * they send the work back is said to a step.
 */
export function answerAt(step: Step | undefined, answer: RequestAnswer): string | undefined {
  if (step?.kind !== "question") return undefined;
  if (answer.kind === "say") return answer.text;
  return answer.kind === "choose" ? step.answers[answer.index]?.say : undefined;
}

/** The same with the question, as the agents after it are told. No words when it was sent back. */
export function chosenAt(step: Step | undefined, answer: RequestAnswer): Omit<SaidBefore, "to"> {
  const text = answerAt(step, answer);
  if (step?.kind !== "question" || text === undefined) return { text: "" };
  return { text, asked: step.question, answerOf: step.id };
}
