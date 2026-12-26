// What a person writes in place of a ready answer.
import { offeredWords } from "./offered-answer.ts";
import { oneLine } from "./signs.ts";
import { type Answer, givesUp } from "./workflow.ts";

// Small or capital letters, spaces and a point at the end make no other answer.
const bare = (words: string) =>
  words.normalize().replaceAll(/\s+/g, " ").trim().replace(/ ?\.$/, "").toLowerCase();

/**
 * Which ready answer these words are, or `null` when they are none. Nobody who writes "stop here"
 * wants the work to go on. This is the only place that compares them.
 */
export function answerInWords(
  answers: readonly { readonly say: string }[],
  words: string,
): number | null {
  const wanted = bare(words);
  if (wanted === "") return null;
  const exact = answers.findIndex(({ say }) => say === words);
  if (exact >= 0) return exact;
  const index = answers.findIndex(({ say }) =>
    [say, offeredWords(say).words].some((one) => bare(one) === wanted),
  );
  return index < 0 ? null : index;
}

/** Whether a person can tell these answers of an agent apart by what is shown of them. */
export const areApart = (says: readonly string[]): boolean =>
  new Set(says.map((say) => bare(offeredWords(say).words))).size === says.length;

/** What the person must know before they write own words where an answer ends the work, or `null`. */
export function ownWordsGoOn(answers: readonly Answer[]): string | null {
  const ending = answers
    .filter((one) => givesUp(answers, one))
    .map(({ say }) => `“${oneLine(say)}”`);
  if (ending.length === 0) return null;
  return `The work goes on with your words. To end it, use ${ending.join(" or ")}.`;
}
