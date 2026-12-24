// What the person themselves wrote for a run, to check a quote of an agent against it.
import { type NumberedRunEvent, saidIn } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { typedGoalOf } from "./goal.ts";
import type { RunRecord } from "./records.ts";
import { Store } from "./store.ts";

// Fewer letters stand everywhere, and more are no single rule.
const fewestLetters = 12;
const mostLetters = 300;

const lettersIn = (text: string) => [...text].length;
const oneSpace = (text: string) => text.replace(/\s+/gu, " ").trim();

// Where a sentence may end: before a capital, or a letter of a script without capitals. A small
// letter, a number, "A)" or a sign such as "-" goes on with what stands before it.
const endSign =
  /(?:(?<![.!?])[.!?]+(?=\s|$)|(?<![。।])[。।]+)\s*(?!\p{L}[.)])(?=[\p{Lu}\p{Lt}\p{Lo}]|$)/gu;
// "Dr.", "e.g." and "2." end nothing, and neither do three dots.
const goesOn = /(?:^|[\s(])(?:\S{0,3}|\S*\.\S*|prof|capt|corp|dept|sept|messrs|approx)\.\s*$/iu;
// After a colon, a question, three dots or a line without an end, all the rest may belong to it.
const opensAll = /[：?？؟]|(?::|\.\.|…)\s|[^.!?。।\s][^\S\n]*\n\s*(?!\p{Ll}|\s)/u;
const question = /[?？؟]/u;

/** A text with single spaces, and where each of its sentences begins and ends in it. */
const inSentences = (text: string) => {
  const opens = text.search(opensAll);
  const ends = Array.from(text.matchAll(endSign), (sign) => sign.index + sign[0].length).filter(
    (end) => (opens === -1 || end <= opens) && !goesOn.test(text.slice(Math.max(0, end - 40), end)),
  );
  let whole = "";
  const places = [...ends, text.length].map((end, index) => {
    const sentence = text.slice(ends[index - 1] ?? 0, end);
    const from = whole.length;
    whole += `${oneSpace(sentence)}${/\s$/u.test(sentence) ? " " : ""}`;
    return { from, to: whole.length };
  });
  return { whole, places };
};

/**
 * The whole sentences that these words stand in, letter by letter, or `null` when the person did not
 * write them. Whole, because "delete the users" can be cut out of "never delete the users". What
 * stands in a question is no rule.
 */
export function quoteFrom(texts: readonly string[], words: string): string | null {
  // An agent often puts signs of its own around what it quotes.
  const asked = oneSpace(words).replace(/^["“”„]+|["“”„]+$/gu, "");
  if (lettersIn(asked) < fewestLetters) return null;
  // One that leaves out "By the way" makes the next word begin with a capital.
  const small = asked.charAt(0).toLowerCase() + asked.slice(1);
  for (const { whole, places } of texts.map(inSentences)) {
    const at = Math.max(whole.indexOf(asked), whole.indexOf(small));
    if (at === -1) continue;
    const from = places.findLast((one) => one.from <= at)?.from ?? 0;
    const to = places.find((one) => one.to >= at + asked.length)?.to;
    const quote = whole.slice(from, to).trim();
    if (lettersIn(quote) <= mostLetters && !question.test(quote)) return quote;
  }
  return null;
}

/**
 * What the person typed for this run until now: the goal, and what they said in it. A goal that they
 * did not type is the name of a drawing. An answer to a question can be a choice that an agent
 * wrote, so it is left out.
 */
export const wordsOfPerson = Effect.fn("wordsOfPerson")(function* (
  run: RunRecord,
  events: readonly NumberedRunEvent[],
) {
  const { plan, workId } = run;
  const typed = yield* (yield* Store).work(workId).pipe(
    Effect.map(typedGoalOf),
    // Without its work nobody can tell whose words the goal is.
    Effect.orElseSucceed(() => ""),
  );
  const said = saidIn({ ...plan, folder: run.folder ?? plan.projectFolder }, events);
  return [
    ...(typed.trim() === plan.goal.trim() ? [plan.goal] : []),
    ...said.filter(({ asked }) => asked === undefined).map(({ text }) => text),
  ];
});
