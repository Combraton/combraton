// What the person wrote for a run, worked out each time that somebody is told of it. No copy is kept,
// because they can take a word back in many places, also long after the run.
import type { Said, WordsOfRun } from "@combraton/memory";
import { type NumberedRunEvent, readHistory } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { Chats, type SaidInChat } from "./chats.ts";
import { notNow } from "./errors.ts";
import { sourceIdOf } from "./new-run.ts";
import { wholeQuote } from "./persons-words.ts";
import { readLog } from "./read-log.ts";
import type { RunRecord } from "./records.ts";
import { chatsIn } from "./run-past.ts";
import { Store } from "./store.ts";

/** Something that the person said, and when. */
interface Timed extends Said {
  readonly at: string;
}

interface Past {
  readonly run: RunRecord;
  readonly events: readonly NumberedRunEvent[];
  readonly said: readonly Timed[];
}

type InChat = SaidInChat & { readonly chatId: string };

/** Takes the oldest message with this text out of the list, and gives its time. */
const takeOut = (open: InChat[], text: string) => {
  const place = open.findIndex((one) => one.text === text);
  return place === -1 ? undefined : open.splice(place, 1)[0]?.at;
};

/**
 * What was said in a run until its end, each with its time. A message to an agent is told at the end
 * of its step, so its time is in the chat. `open` loses each message that is found.
 */
function pastOf(
  run: RunRecord,
  events: readonly NumberedRunEvent[],
  { earlier, open }: { readonly earlier: readonly Past[]; readonly open: InChat[] },
): Past {
  const { said, saidAt } = readHistory(
    { ...run.plan, folder: run.folder ?? run.plan.projectFolder },
    events,
  );
  const source = earlier.find((one) => one.run.runId === sourceIdOf(run));
  const inherited = run.plan.saidBefore?.length ?? 0;
  const timed = said.map(({ text, asked }, place): Timed => {
    // Words that a run took over from another one have their time there.
    const before = place < inherited ? source?.said[place]?.at : undefined;
    const told = events.find(({ number }) => number === saidAt[place]);
    const isMessage = told?.event.type === "stepEnded" && asked === undefined;
    const typed = isMessage ? takeOut(open, text) : undefined;
    return { text, asked, at: before ?? typed ?? told?.at ?? run.startedAt };
  });
  return { run, events, said: timed };
}

/**
 * Whether the person said something in a run that nobody here knows: an answer to an agent that asked
 * in its own chat, or a note to go on that no step was sent before the run ended.
 */
const hasUnknown = ({ events, said }: Past) =>
  events.some(({ event }) => {
    if (event.type === "agentAsked") return true;
    if (event.type !== "continued" || event.note.trim() === "") return false;
    return !said.some(({ text }) => text === event.note);
  });

const beginsWith = (said: readonly Timed[], other: readonly Timed[]) =>
  other.every(({ text, asked }, at) => said[at]?.text === text && said[at].asked === asked);

/**
 * What the person wrote in the chats of this run after its end, out of the messages that no event has.
 * `null` when any of these is elsewhere: between two steps, to an agent that never came to an end, or
 * in another chat.
 */
function laterIn({ plan, view, endedAt }: RunRecord, open: readonly InChat[]) {
  const taken = plan.reused.map(({ chatId }) => chatId);
  const own = view?.steps.map(({ chatId }) => chatId).filter((id) => !taken.includes(id)) ?? [];
  const later = open.flatMap(({ at, text, chatId }): readonly Timed[] =>
    text !== null && endedAt !== null && at > endedAt && own.includes(chatId) ? [{ text, at }] : [],
  );
  return later.length === open.length ? later : null;
}

/** All that the app knows of what was said for a work, in its runs and in its chats. */
const readWork = Effect.fnUntraced(function* (workId: string) {
  const store = yield* Store;
  const chats = yield* Chats;
  const { written } = yield* store.work(workId);
  const saved = yield* store.runsOf(workId);
  // What the person said there may be in a log that nobody can read, so nothing here is sure.
  if (saved.some(({ seen }) => seen.endedUnread))
    return yield* notNow("The log of a run is missing.");
  const runs = yield* Effect.forEach(saved, (run) =>
    Effect.map(readLog(run.runId), (events) => ({ run, events })),
  );
  const known = runs.flatMap(({ events }) => chatsIn(events));
  const chatIds = new Set([...(yield* store.chatsOf(workId)), ...known]);
  const inChats = yield* Effect.forEach(chatIds, (chatId) =>
    Effect.map(chats.personSaid(chatId), (all) => all.map((one) => ({ ...one, chatId }))),
  );
  const open = inChats.flat().toSorted((a, b) => (a.at < b.at ? -1 : 1));
  const pasts: Past[] = [];
  for (const { run, events } of runs) pasts.push(pastOf(run, events, { earlier: pasts, open }));
  return { written, pasts, open };
});

/**
 * Whether the person took words back, or wrote new ones, in what they changed for a step. Nobody can
 * tell which of their older words that ends. What only an agent said is none of their words.
 */
const takesWordsBack = ({ plan: { given, workflow } }: RunRecord) =>
  (given?.changes ?? []).some((change) => {
    if (change.part === "memory") return false;
    if (change.part !== "handOff" || change.text !== null) return true;
    return workflow.steps.find(({ id }) => id === change.stepId)?.kind === "question";
  });

/**
 * All that the person wrote and chose for this run until now, in its order, or `null` when any part of
 * it may be missing. This is the only place that decides it, and a doubt always means `null`: a
 * missing quote costs little, and a rule that the person has taken back can cost a lot.
 */
function wordsIn(
  run: RunRecord,
  { written, pasts, open }: Effect.Success<ReturnType<typeof readWork>>,
): readonly Timed[] | null {
  const { wroteBefore } = run.plan;
  if (wroteBefore === undefined || !Equal.equals(written, wroteBefore)) return null;
  const said = pasts.find((one) => one.run.runId === run.runId)?.said ?? [];
  // Whatever was said in another run of this work has to stand in this one too.
  if (pasts.some((one) => hasUnknown(one) || !beginsWith(said, one.said))) return null;
  if (pasts.some((one) => takesWordsBack(one.run))) return null;
  const later = laterIn(run, open);
  if (later === null) return null;
  const before = wroteBefore.map((one) => ({ at: "", ...one, wrote: true as const }));
  const all = [...before, ...said, ...later];
  const isInOrder = all.every(({ at }, place) => at !== "" && at >= (all[place - 1]?.at ?? ""));
  // The same words in a later run are newer ones: only there do they stand last.
  const last = all.at(-1)?.at ?? "";
  const isNewest = pasts.every((one) => one.said.every(({ at }) => at <= last));
  return isInOrder && isNewest ? all : null;
}

/** The words of these runs of one work. Where the app cannot read them, no run is in the list. */
const wordsOf = Effect.fn("wordsOf")(
  function* (workId: string, runs: readonly RunRecord[]) {
    const work = yield* readWork(workId);
    return runs.map((run) => ({ runId: run.runId, words: wordsIn(run, work) }));
  },
  Effect.catch((error) =>
    Effect.logWarning("Nobody can tell what the person wrote for a work", { error }).pipe(
      Effect.as([]),
    ),
  ),
);

/** What the person wrote for this run, as it is now. `null` when any of it may be missing. */
export const wordsNow = (run: RunRecord) =>
  Effect.map(wordsOf(run.workId, [run]), ([own]) => own?.words ?? null);

/** The same as one quote for each of these runs, with the time of its last word. */
export const quotesNow = Effect.fn("quotesNow")(function* (runIds: readonly string[]) {
  if (runIds.length === 0) return new Map<string, WordsOfRun>();
  const asked = new Set(runIds);
  const every = yield* (yield* Store).runs.pipe(Effect.orElseSucceed(() => []));
  const runs = every.filter(({ runId }) => asked.has(runId));
  const byWork = Map.groupBy(runs, ({ workId }) => workId);
  const all = yield* Effect.forEach(byWork, ([workId, own]) => wordsOf(workId, own), {
    concurrency: 5,
  });
  return new Map(
    all.flat().flatMap(({ runId, words }) => {
      const text = words && wholeQuote(words);
      const at = words?.at(-1)?.at;
      return text === null || at === undefined ? [] : [[runId, { text, at }] as const];
    }),
  );
});
