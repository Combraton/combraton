// What the person themselves wrote for a run, to check a quote of an agent against it.
import { fitsWhole } from "@combraton/memory";
import { type NumberedRunEvent, saidIn } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { typedGoalOf } from "./goal.ts";
import type { RunRecord } from "./records.ts";
import { Store } from "./store.ts";

// Fewer letters stand everywhere.
const fewestLetters = 12;
// These are our words. They stand between the goal and each later message, so that "Stop, I meant
// Postgres." is seen as a correction.
const later = " [Later:] ";

const oneSpace = (text: string) => text.replace(/\s+/gu, " ").trim();

/** Whether nothing stands in a text but questions. */
const onlyAsks = (text: string) =>
  !/\p{L}/u.test(text.replace(/(?:[^.!…。।！?？؟]|[.!…](?!\s))*[?？؟]+/gu, ""));

/**
 * All that the person wrote, when these words of an agent stand in it letter by letter, else `null`.
 * All, because no rule can tell which sentence takes back another one. Where it is too long to be
 * told whole, or only asks something, there is none.
 */
export function quoteFrom(texts: readonly string[], words: string): string | null {
  if (!fitsWhole(words)) return null;
  // An agent often puts signs of its own around what it quotes.
  const asked = oneSpace(words).replace(/^["“”„]+|["“”„]+$/gu, "");
  if ([...asked].length < fewestLetters) return null;
  // One that leaves out "By the way" makes the next word begin with a capital.
  const small = asked.charAt(0).toLowerCase() + asked.slice(1);
  const wrote = texts.map(oneSpace);
  const quote = wrote.join(later);
  if (!fitsWhole(quote) || wrote.every(onlyAsks)) return null;
  return wrote.some((text) => text.includes(asked) || text.includes(small)) ? quote : null;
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
