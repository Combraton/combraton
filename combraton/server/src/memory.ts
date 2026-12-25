// What a project remembers: the calls of the memory page.
import { cleanText } from "@combraton/drawing";
import type { MemoryRow, NoteKind } from "@combraton/drawing/views";
import {
  idOf,
  type ListedMemory,
  type MemoryError,
  ProjectMemory,
  type WordsOfRun,
} from "@combraton/memory";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { broken, notFound, wrongInput } from "./errors.ts";
import { projectFolderOf } from "./project-setup.ts";
import { otherPathOf } from "./new-run.ts";
import { folderNow, type RunRecord } from "./records.ts";
import { quoteOf, runsWithQuotes, saveMissing } from "./step-notes.ts";
import { Store } from "./store.ts";
import { quotesNow } from "./words-now.ts";

const refused = (error: MemoryError) =>
  error.reason === "notFound" ? Effect.fail(notFound("note")) : broken(error.message)(error.cause);

const emptyNote = wrongInput("A note needs some text.", "Write one sentence.");

/** The person's own folder of a project, for a look at the files that a note names. */
const projectOf = Effect.fnUntraced(function* (projectId: string) {
  return { id: projectId, folder: yield* projectFolderOf(projectId) };
});

/**
 * The folders of the runs whose changes may still come into the person's folder. What their notes say
 * is about the files there. A merge settles that for its run and for the other path of it.
 */
const runFoldersOf = Effect.fnUntraced(function* (projectId: string) {
  const fs = yield* FileSystem.FileSystem;
  const runs = (yield* (yield* Store).runs).filter(({ plan }) => plan.projectId === projectId);
  const isOpen = (run: RunRecord) =>
    [run, otherPathOf(run, runs)].every((path) => (path?.mergedAt ?? null) === null);
  const open = runs.flatMap((run) => {
    const folder = folderNow(run);
    return folder !== null && isOpen(run) ? [[run.runId, folder] as const] : [];
  });
  const isThere = ([, folder]: (typeof open)[number]) =>
    fs.exists(folder).pipe(Effect.orElseSucceed(() => false));
  return new Map(yield* Effect.filter(open, isThere, { concurrency: 10 }));
});

/** The project, with the folder in which `listMemory` looks for the files of this note. */
const projectOfNote = Effect.fnUntraced(function* (projectId: string, memoryId: string) {
  const project = yield* projectOf(projectId);
  const found = yield* (yield* ProjectMemory).find({ ids: [memoryId] }).pipe(Effect.catch(refused));
  const runId = found.get(memoryId)?.source.runId;
  if (!runId) return project;
  return { ...project, folder: (yield* runFoldersOf(projectId)).get(runId) ?? project.folder };
});

const rowOf = (
  { memory, uses, maybeOutdated, changedFiles }: ListedMemory,
  words: WordsOfRun | undefined,
): MemoryRow => ({
  memoryId: memory.id,
  kind: memory.kind,
  text: memory.text,
  by: memory.by,
  confirmed: memory.confirmed,
  maybeOutdated,
  changedFiles,
  files: memory.files.map(({ path }) => path),
  // The day that agents are told: the one of the last word, or of a note that counts with its own text.
  savedAt: words === undefined || memory.confirmed ? memory.savedAt : words.at,
  source: memory.source,
  ...(words === undefined ? {} : { quote: words.text }),
  uses: uses.map(({ how, by, workId, stepId, chatId, at }) => ({
    how,
    by,
    workId,
    stepId,
    chatId,
    at,
  })),
});

/** Every memory of a project, the newest first, and whether its agents use them. */
export const listMemory = Effect.fn("listMemory")(function* (input: {
  readonly projectId: string;
}) {
  const project = yield* projectOf(input.projectId);
  const memory = yield* ProjectMemory;
  const runFolders = yield* runFoldersOf(input.projectId);
  const all = yield* memory.list({ project, runFolders }).pipe(Effect.catch(refused));
  const isOn = yield* memory.isOn({ project }).pipe(Effect.catch(refused));
  // The same words that agents are told.
  const quotes = yield* quotesNow(runsWithQuotes(all.map(({ memory }) => memory)));
  const memories = all.map((one) => rowOf(one, quoteOf(one.memory, quotes)));
  return { isOn, memories };
});

/**
 * Saves what the person wrote or picked, so it is confirmed. Saving a note that is there says that it
 * is still true: its files count from now on as they are now.
 */
export const saveMemory = Effect.fn("saveMemory")(function* (input: {
  readonly projectId: string;
  readonly kind: NoteKind;
  readonly text: string;
  readonly files: readonly string[];
  readonly chatId: string | null;
}) {
  const { projectId, kind, files, chatId } = input;
  const text = cleanText(input.text);
  const project = yield* projectOfNote(projectId, idOf(projectId, { kind, text }));
  const source = { workId: null, runId: null, stepId: null, chatId };
  const [saved] = yield* (yield* ProjectMemory)
    .save({ project, notes: [{ kind, text, files, by: "person", source }] })
    .pipe(Effect.catch(refused));
  if (!saved) return yield* emptyNote;
  return { memoryId: saved.id };
});

/**
 * Takes the person's words back from the works that these notes are from. No note of these works has
 * them any more, nor one that comes later.
 */
const takeWordsBack = Effect.fnUntraced(function* (ids: readonly string[]) {
  const found = yield* (yield* ProjectMemory).find({ ids }).pipe(Effect.catch(refused));
  const workIds = [...found.values()].flatMap((one) =>
    one?.quote && one.source.workId ? [one.source.workId] : [],
  );
  for (const workId of new Set(workIds)) {
    yield* (yield* Store).changeWork(workId, (work) => Effect.succeed({ ...work, written: null }));
  }
});

/** Puts the person's own words in the place of a note. The text is then theirs, and confirmed. */
export const changeMemory = Effect.fn("changeMemory")(function* (input: {
  readonly projectId: string;
  readonly memoryId: string;
  readonly text: string;
  readonly files: readonly string[];
}) {
  const { projectId, memoryId, files } = input;
  const text = cleanText(input.text);
  if (text === "") return yield* emptyNote;
  const project = yield* projectOfNote(projectId, memoryId);
  const memory = yield* ProjectMemory;
  const before = (yield* memory.find({ ids: [memoryId] }).pipe(Effect.catch(refused))).get(
    memoryId,
  );
  // The same text again only says that it is still true.
  if (before?.text !== text) yield* takeWordsBack([memoryId]);
  const changed = yield* memory
    .change({ project, id: memoryId, text, files })
    .pipe(Effect.catch(refused));
  return { memoryId: changed.id };
});

/** Turns memory on or off for the agents of a project. The person still sees and saves notes. */
export const turnMemory = Effect.fn("turnMemory")(function* (input: {
  readonly projectId: string;
  readonly on: boolean;
}) {
  const project = yield* projectOf(input.projectId);
  yield* (yield* ProjectMemory).turn({ project, on: input.on }).pipe(Effect.catch(refused));
  return {};
});

/**
 * Keeps or drops notes. Only the person can, so nothing but the page may call this. A receipt also
 * shows notes that memory does not have, so those are saved first.
 */
export const decideMemory = Effect.fn("decideMemory")(function* (input: {
  readonly memoryIds: readonly string[];
  readonly keep: boolean;
}) {
  const memory = yield* ProjectMemory;
  const ids = input.memoryIds;
  const known = yield* memory.find({ ids }).pipe(Effect.catch(refused));
  yield* saveMissing(ids.filter((id) => !known.has(id))).pipe(
    Effect.catchTags({ MemoryError: refused }),
  );
  if (!input.keep) yield* takeWordsBack(ids);
  yield* (input.keep ? memory.confirm({ ids }) : memory.drop({ ids })).pipe(Effect.catch(refused));
  return {};
});
