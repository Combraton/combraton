// What the person themselves wrote for a run, to check a quote of an agent against it.
import { asQuote, fitsWhole, oneSpace, type Said } from "@combraton/memory";
import { type NumberedRunEvent, saidIn } from "@combraton/runner";
import * as Effect from "effect/Effect";

import type { RunRecord } from "./records.ts";
import { eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";

// Fewer letters stand everywhere. Only an answer can be shorter, when all of it is named.
const fewestLetters = 12;

/** Whether nothing stands in a text but questions. */
const onlyAsks = (text: string) =>
  !/\p{L}/u.test(text.replace(/(?:[^.!…。।！?？؟]|[.!…](?!\s))*[?？؟]+/gu, ""));

/**
 * All that the person wrote and chose, when these words of an agent stand letter by letter in what
 * they typed or in an answer that they chose, else `null`. All, because no rule can tell which
 * sentence takes back another one. A question is never theirs. Where it is too long to be told whole,
 * or they typed nothing but questions, there is none.
 */
export function quoteFrom(texts: readonly Said[], words: string): string | null {
  if (!fitsWhole(words)) return null;
  // An agent often puts signs of its own around what it quotes.
  const named = oneSpace(words).replace(/^["“”„]+|["“”„]+$/gu, "");
  // One that leaves out "By the way" makes the next word begin with a capital.
  const spellings = [named, named.charAt(0).toLowerCase() + named.slice(1)];
  const isLong = [...named].length >= fewestLetters;
  const holds = ({ text, asked }: Said) => {
    const said = oneSpace(text);
    // An answer is often one word, such as "Postgres".
    if (asked !== undefined && spellings.includes(said)) return true;
    return isLong && spellings.some((spelling) => said.includes(spelling));
  };
  const quote = asQuote(texts);
  const typed = texts.filter(({ asked, wrote }) => asked === undefined || wrote);
  if (!fitsWhole(quote) || typed.every(({ text }) => onlyAsks(oneSpace(text)))) return null;
  return texts.some(holds) ? quote : null;
}

/** What was said in a run, or `null` when an agent asked in its chat: nobody here knows the answer. */
export const saidInRun = (run: RunRecord, events: readonly NumberedRunEvent[]) =>
  events.some(({ event }) => event.type === "agentAsked")
    ? null
    : saidIn({ ...run.plan, folder: run.folder ?? run.plan.projectFolder }, events);

/** Whether a second path knows all that the person said in the first one, also later. */
const knowsFirstPath = Effect.fnUntraced(function* ({ branchedFrom, plan }: RunRecord) {
  if (branchedFrom === null) return true;
  const first = yield* (yield* Store).run(branchedFrom.runId);
  const said = saidInRun(first, yield* eventsOf(first));
  return said !== null && said.length === (plan.saidBefore ?? []).length;
});

/**
 * All that the person wrote for this run until now, and what they chose at its questions, in its
 * order. Any of it can take back all the rest, so there is nothing when a part may be missing.
 */
export const wordsOfPerson = Effect.fn("wordsOfPerson")(function* (
  run: RunRecord,
  events: readonly NumberedRunEvent[],
) {
  const { wroteBefore } = run.plan;
  const said = saidInRun(run, events);
  if (wroteBefore === undefined || said === null || !(yield* knowsFirstPath(run))) return [];
  const before = wroteBefore.map((one): Said => ({ ...one, wrote: true }));
  return [...before, ...said];
});
