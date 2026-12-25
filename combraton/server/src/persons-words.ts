// What the person themselves wrote for a run, to check a quote of an agent against it.
import { fitsWhole } from "@combraton/memory";
import { type NumberedRunEvent, type PersonSaid, saidIn } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { typedGoalOf } from "./goal.ts";
import type { RunRecord } from "./records.ts";
import { eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";

// Fewer letters stand everywhere. Only a chosen answer can be shorter, when all of it is named.
const fewestLetters = 12;

const oneSpace = (text: string) => text.replace(/\s+/gu, " ").trim();

// An agent may have written the question and its answers, so they must not look like our marks.
const withoutMarks = (text: string) =>
  oneSpace(text)
    .replace(/[[［]/gu, "(")
    .replace(/[\]］]/gu, ")")
    .replace(/\b(chose)\s*:/giu, "$1");

// What stands in square brackets is ours. It shows that "Stop, I meant Postgres." came later, and
// which words the person only chose.
const marked = ({ text, asked }: PersonSaid, place: number) => {
  if (asked !== undefined) return `[Asked: ${withoutMarks(asked)} Chose: ${withoutMarks(text)}]`;
  return place === 0 ? oneSpace(text) : `[Later:] ${oneSpace(text)}`;
};

/** Whether nothing stands in a text but questions. */
const onlyAsks = (text: string) =>
  !/\p{L}/u.test(text.replace(/(?:[^.!…。।！?？؟]|[.!…](?!\s))*[?？؟]+/gu, ""));

/**
 * All that the person wrote and chose, when these words of an agent stand letter by letter in what
 * they typed or in an answer that they chose, else `null`. All, because no rule can tell which
 * sentence takes back another one. A question is never theirs. Where it is too long to be told whole,
 * or they typed nothing but questions, there is none.
 */
export function quoteFrom(texts: readonly PersonSaid[], words: string): string | null {
  if (!fitsWhole(words)) return null;
  // An agent often puts signs of its own around what it quotes.
  const named = oneSpace(words).replace(/^["“”„]+|["“”„]+$/gu, "");
  // One that leaves out "By the way" makes the next word begin with a capital.
  const spellings = [named, named.charAt(0).toLowerCase() + named.slice(1)];
  const isLong = [...named].length >= fewestLetters;
  const holds = ({ text, asked }: PersonSaid) => {
    const said = oneSpace(text);
    // A chosen answer is often one word, such as "Postgres".
    if (asked !== undefined && spellings.includes(said)) return true;
    return isLong && spellings.some((spelling) => said.includes(spelling));
  };
  const quote = texts.map(marked).join(" ");
  const typed = texts.filter(({ asked }) => asked === undefined);
  if (!fitsWhole(quote) || typed.every(({ text }) => onlyAsks(oneSpace(text)))) return null;
  return texts.some(holds) ? quote : null;
}

/** Whether an agent asked something in its chat, in this run or in one that it branched from. */
const askedInChat = Effect.fnUntraced(function* (
  run: RunRecord,
  events: readonly NumberedRunEvent[],
) {
  let [from, all] = [run.branchedFrom, events];
  while (from !== null && !all.some(({ event }) => event.type === "agentAsked")) {
    const before = yield* (yield* Store).run(from.runId);
    [from, all] = [before.branchedFrom, yield* eventsOf(before)];
  }
  return all.some(({ event }) => event.type === "agentAsked");
});

/**
 * What the person wrote for this run until now, and what they chose at its questions, in its order. A
 * goal that they did not type is the name of a drawing. Nobody here knows what they answered to an
 * agent in its chat, and it can take back all the rest, so then there is nothing.
 */
export const wordsOfPerson = Effect.fn("wordsOfPerson")(function* (
  run: RunRecord,
  events: readonly NumberedRunEvent[],
) {
  if (yield* askedInChat(run, events)) return [];
  const { plan, workId } = run;
  const typed = yield* (yield* Store).work(workId).pipe(
    Effect.map(typedGoalOf),
    // Without its work nobody can tell whose words the goal is.
    Effect.orElseSucceed(() => ""),
  );
  const said = saidIn({ ...plan, folder: run.folder ?? plan.projectFolder }, events);
  return [...(typed.trim() === plan.goal.trim() ? [{ text: plan.goal }] : []), ...said];
});
