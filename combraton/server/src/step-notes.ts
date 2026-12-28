// The notes that steps write down, and what a step was given: between the runs and the memory.
import { cleanLine, type Step } from "@combraton/drawing";
import type { GivenMemory, NoteView } from "@combraton/drawing/views";
import {
  idOf,
  type Memory,
  type MemoryError,
  type Project,
  ProjectMemory,
  type Said,
  type WordsOfRun,
} from "@combraton/memory";
import type { NumberedRunEvent, StepEnd } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { isSettled, unsureSteps } from "./other-paths.ts";
import { quoteFrom } from "./persons-words.ts";
import { folderNow, type RunRecord } from "./records.ts";
import { agentOf, eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";
import { quotesNow, wordsNow } from "./words-now.ts";

// A step that writes down more than this has not chosen what matters.
const mostNotes = 20;
// As much as an agent is given of one note, and as much as it can note in a chat.
const mostLetters = 600;

/** What an agent wrote down, as it is saved and shown: one short line in which nothing hides. */
export const noteText = (text: string): string => {
  const letters = [...cleanLine(text)];
  if (letters.length <= mostLetters) return letters.join("");
  return `${letters.slice(0, mostLetters - 1).join("")}…`;
};

/** The files of a run are in its own folder until the person takes them. */
const projectOfRun = (run: RunRecord): Project => ({
  id: run.plan.projectId,
  folder: folderNow(run) ?? run.plan.projectFolder,
});

type Planned = Pick<RunRecord, "plan">;

/** The note with the text and the id that memory has for it. An older receipt has other ones. */
const asSaved = <Note extends Pick<NoteView, "kind" | "text">>({ plan }: Planned, note: Note) => {
  const text = noteText(note.text);
  return { ...note, text, memoryId: idOf(plan.projectId, { kind: note.kind, text }) };
};

/**
 * The notes of a step as they came out of it. What an agent wrote down as the person's words is still
 * the agent's report, and nobody has confirmed it. Only a quote that stands in `words`, which the
 * person wrote, is theirs. What the agent found out itself is its own, whatever it quotes.
 */
export const notesOf = (
  run: Planned,
  step: Step,
  { notes }: Pick<StepEnd, "notes">,
  words: readonly Said[] = [],
): readonly NoteView[] => {
  const agent = agentOf(step);
  if (agent === null) return [];
  return notes
    .map(({ kind, by, text, files, quote: asked = "" }) => {
      const isOwn = kind === "finding" && by === "agent";
      const quote = isOwn ? null : quoteFrom(words, asked);
      const note = { kind, text, by: agent, confirmed: false, files };
      return asSaved(run, quote === null ? note : { ...note, quote });
    })
    .filter(({ text }) => text !== "")
    .slice(0, mostNotes);
};

/** The step and the chat that a round ended in. */
const whereEnded = (run: RunRecord, before: readonly NumberedRunEvent[], stepId: string) => {
  const chats = before.flatMap(({ event }) =>
    (event.type === "stepStarted" || event.type === "agentRestarted") && event.stepId === stepId
      ? [event.chatId]
      : [],
  );
  return {
    step: run.plan.workflow.steps.find(({ id }) => id === stepId),
    chatId: chats.at(-1) ?? null,
  };
};

/** Every note in these events of a run, with where it comes from and the person's words behind it. */
const notesIn = Effect.fnUntraced(function* (run: RunRecord, events: readonly NumberedRunEvent[]) {
  if (events.length === 0) return [];
  const words = (yield* wordsNow(run)) ?? [];
  const notes = events.flatMap(({ event }, place) => {
    if (event.type !== "stepEnded") return [];
    const { step, chatId } = whereEnded(run, events.slice(0, place), event.stepId);
    if (!step) return [];
    const source = { workId: run.workId, runId: run.runId, stepId: step.id, chatId };
    return notesOf(run, step, event.end, words).map((note) => ({ ...note, source }));
  });
  // A step that writes a note again without the person's words does not take them from it.
  const quotes = new Map(
    notes.flatMap(({ memoryId, quote }) =>
      quote === undefined ? [] : [[memoryId, quote] as const],
    ),
  );
  return notes.map((note) => {
    const quote = quotes.get(note.memoryId);
    return quote === undefined ? note : { ...note, quote };
  });
});

/**
 * Saves the notes that a run has written down until now. What memory has already stays as it is, so
 * this can come again: at each end of a step, and once more for the receipt, for notes that could not
 * be saved before. A run goes on also without them.
 */
export const keepNotes = Effect.fn("keepNotes")(
  function* (runId: string, events: readonly NumberedRunEvent[]) {
    const run = yield* (yield* Store).run(runId);
    const notes = yield* notesIn(run, events);
    if (notes.length === 0) return;
    const { archived } = yield* (yield* Store).work(run.workId);
    const { startedAt, branchedFrom } = run;
    const doneRun = isSettled(run, archived)
      ? { startedAt, branchedFrom: branchedFrom?.runId ?? null }
      : null;
    yield* (yield* ProjectMemory).save({
      project: projectOfRun(run),
      notes,
      doneRun,
      unsureSteps: yield* unsureSteps(run.plan.projectId),
    });
  },
  Effect.catch((error) => Effect.logWarning("The notes of a run are not saved", { error })),
);

/** Saves those of these notes that a run wrote down, because the person now decides on them. */
export const saveMissing = Effect.fn("saveMissing")(function* (ids: readonly string[]) {
  const missing = new Set(ids);
  if (missing.size === 0) return;
  const memory = yield* ProjectMemory;
  for (const run of yield* (yield* Store).runs) {
    // A run without a receipt goes on, and only its events know its notes.
    const mayHave = run.receipt?.decisions.some((note) => missing.has(asSaved(run, note).memoryId));
    if (mayHave === false) continue;
    const all = yield* notesIn(run, yield* eventsOf(run));
    const notes = all.filter(({ memoryId }) => missing.has(memoryId));
    if (notes.length === 0) continue;
    yield* memory.save({ project: projectOfRun(run), notes, personAsked: true });
    for (const { memoryId } of notes) missing.delete(memoryId);
  }
});

/** The runs of the notes in which an agent pointed at the person's words. */
export const runsWithQuotes = (memories: readonly Memory[]): readonly string[] =>
  memories.flatMap(({ quote, source }) => (quote && source.runId ? [source.runId] : []));

/** What the person wrote for the run of such a note, as it is now. */
export const quoteOf = (
  { quote, source }: Memory,
  quotes: ReadonlyMap<string, WordsOfRun>,
): WordsOfRun | undefined => (quote ? quotes.get(source.runId ?? "") : undefined);

// Where the person's own words count, they stand there as the person's.
const asDecided = (note: NoteView, memory: Memory, quote: string | undefined): NoteView => {
  const { text, confirmed } = memory;
  const known = { ...note, memoryId: memory.id, text, confirmed };
  const now = quote === undefined ? known : { ...known, quote };
  if (memory.by !== "person") return now;
  return { ...now, by: memory.by, files: memory.files.map(({ path }) => path) };
};

/**
 * The notes as they count now, each once, without those that the person dropped, and how many these
 * are. A note that memory does not have, or cannot give now, stays as it came out of its step.
 */
export const notesNow = Effect.fn("notesNow")(function* (run: Planned, came: readonly NoteView[]) {
  const once = new Map(came.map((note) => asSaved(run, note)).map((one) => [one.memoryId, one]));
  if (once.size === 0) return { notes: [], dropped: 0 };
  const found = yield* (yield* ProjectMemory)
    .find({ ids: [...once.keys()] })
    .pipe(
      Effect.catch((error) =>
        Effect.logWarning("What the person said about notes cannot be read", { error }).pipe(
          Effect.as<ReadonlyMap<string, Memory | null>>(new Map()),
        ),
      ),
    );
  const quotes = yield* quotesNow(
    runsWithQuotes([...found.values()].filter((one) => one !== null)),
  );
  const notes = [...once].flatMap(([id, note]) => {
    const memory = found.get(id);
    if (memory === null) return [];
    return [memory ? asDecided(note, memory, quoteOf(memory, quotes)?.text) : note];
  });
  // The person's words can take the place of two notes.
  const shown = [...new Map(notes.map((note) => [note.memoryId, note])).values()];
  return { notes: shown, dropped: once.size - notes.length };
});

// A step that ran before there was a memory, or that is no agent's, has nothing kept for it.
const wasGivenNothing = (error: MemoryError) =>
  (error.reason === "notFound"
    ? Effect.void
    : Effect.logWarning("What a step was given cannot be read", { error })
  ).pipe(Effect.as({ memoryGiven: [], memoryText: "", notSearched: [] }));

/** Word for word what a step was given from memory in one round. */
export const givenTo = Effect.fn("givenTo")(function* (
  run: RunRecord,
  step: { readonly stepId: string; readonly round: number },
) {
  const { items, notSearched, text } = yield* (yield* ProjectMemory).show({
    project: projectOfRun(run),
    runId: run.runId,
    ...step,
  });
  const memoryGiven = items.map(({ memory, maybeOutdated }): GivenMemory => ({
    memoryId: memory.id,
    text: memory.text,
    confirmed: memory.confirmed,
    maybeOutdated,
    ...(memory.quote === undefined ? {} : { quote: memory.quote }),
    kind: memory.kind,
    by: memory.by,
    source: memory.source,
  }));
  return { memoryGiven, memoryText: text, notSearched };
}, Effect.catch(wasGivenNothing));
