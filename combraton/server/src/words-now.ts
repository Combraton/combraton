// What the person wrote for a run, worked out each time that somebody is told of it. No copy is kept,
// because they can take a word back in many places, also long after the run.
import type { Said } from "@combraton/memory";
import { type NumberedRunEvent, RunLog, type SaidBefore, saidIn } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { Chats, type SaidInChat } from "./chats.ts";
import { wholeQuote } from "./persons-words.ts";
import type { RunRecord } from "./records.ts";
import { chatsIn } from "./run-past.ts";
import { Store } from "./store.ts";

interface Past {
  readonly run: RunRecord;
  readonly events: readonly NumberedRunEvent[];
  readonly said: readonly SaidBefore[];
}

const pastOf = Effect.fnUntraced(function* (run: RunRecord) {
  const events = yield* (yield* RunLog).read(run.runId);
  const folder = run.folder ?? run.plan.projectFolder;
  const past: Past = { run, events, said: saidIn({ ...run.plan, folder }, events) };
  return past;
});

/** Nobody here knows the answer to an agent that asked in its own chat. */
const askedInChat = ({ events }: Past) => events.some(({ event }) => event.type === "agentAsked");

const beginsWith = (said: readonly SaidBefore[], other: readonly SaidBefore[]) =>
  other.every(({ text, asked }, at) => said[at]?.text === text && said[at].asked === asked);

/** What the events of a run have from the chats of its steps. */
const heardIn = ({ events }: Past) =>
  events.flatMap(({ event }) =>
    event.type === "stepEnded"
      ? (event.end.personSaid ?? []).filter(({ asked }) => asked === undefined)
      : [],
  );

/**
 * What the person wrote in the chats of this run after its end. `null` when they wrote anything else
 * that no event has: between two steps, to an agent that never came to an end, or in another chat.
 */
function laterIn(
  { plan, view, endedAt }: RunRecord,
  heard: readonly string[],
  written: readonly (SaidInChat & { readonly chatId: string })[],
): readonly Said[] | null {
  const taken = plan.reused.map(({ chatId }) => chatId);
  const own = view?.steps.map(({ chatId }) => chatId).filter((id) => !taken.includes(id)) ?? [];
  const open = [...heard];
  const later: Said[] = [];
  for (const { at, text, chatId } of written.toSorted((a, b) => (a.at < b.at ? -1 : 1))) {
    const place = text === null ? -1 : open.indexOf(text);
    if (place !== -1) open.splice(place, 1);
    else if (text !== null && endedAt !== null && at > endedAt && own.includes(chatId)) {
      later.push({ text });
    } else return null;
  }
  return later;
}

/** All that the app knows of what was said for a work, in its runs and in its chats. */
const readWork = Effect.fnUntraced(function* (workId: string) {
  const store = yield* Store;
  const chats = yield* Chats;
  const { written } = yield* store.work(workId);
  const pasts = yield* Effect.forEach(yield* store.runsOf(workId), pastOf);
  const known = pasts.flatMap(({ events }) => chatsIn(events));
  const chatIds = new Set([...(yield* store.chatsOf(workId)), ...known]);
  const inChats = yield* Effect.forEach(chatIds, (chatId) =>
    Effect.map(chats.personSaid(chatId), (all) => all.map((one) => ({ ...one, chatId }))),
  );
  return { written, pasts, inChats: inChats.flat() };
});

/**
 * All that the person wrote and chose for this run until now, in its order, or `null` when any part of
 * it may be missing. This is the only place that decides it, and a doubt always means `null`: a
 * missing quote costs little, and a rule that the person has taken back can cost a lot.
 */
function wordsIn(
  run: RunRecord,
  { written, pasts, inChats }: Effect.Success<ReturnType<typeof readWork>>,
): readonly Said[] | null {
  const { wroteBefore } = run.plan;
  if (wroteBefore === undefined || !Equal.equals(written, wroteBefore)) return null;
  const said = pasts.find((one) => one.run.runId === run.runId)?.said ?? [];
  // Whatever was said in another run of this work has to stand in this one too.
  if (pasts.some((one) => askedInChat(one) || !beginsWith(said, one.said))) return null;
  const heard = pasts.flatMap(heardIn).map(({ text }) => text);
  const later = laterIn(run, heard, inChats);
  return later && [...wroteBefore.map((one): Said => ({ ...one, wrote: true })), ...said, ...later];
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

/** The same as one quote for each of these runs. A run without one is missing. */
export const quotesNow = Effect.fn("quotesNow")(function* (runIds: readonly string[]) {
  if (runIds.length === 0) return new Map<string, string>();
  const asked = new Set(runIds);
  const every = yield* (yield* Store).runs.pipe(Effect.orElseSucceed(() => []));
  const runs = every.filter(({ runId }) => asked.has(runId));
  const byWork = Map.groupBy(runs, ({ workId }) => workId);
  const all = yield* Effect.forEach(byWork, ([workId, own]) => wordsOf(workId, own), {
    concurrency: 5,
  });
  return new Map(
    all.flat().flatMap(({ runId, words }) => {
      const quote = words && wholeQuote(words);
      return quote === null ? [] : [[runId, quote] as const];
    }),
  );
});
