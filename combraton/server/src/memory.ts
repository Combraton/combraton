// What a project remembers: the calls of the memory page, and the notes that steps write down.
import type { Step } from "@combraton/drawing";
import type { GivenMemory, MemoryRow, NoteKind, NoteView } from "@combraton/drawing/views";
import {
  idOf,
  type ListedMemory,
  type MemoryError,
  type Project,
  ProjectMemory,
} from "@combraton/memory";
import type { NumberedRunEvent, StepEnd } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { broken, notFound, wrongInput } from "./errors.ts";
import { projectFolderOf } from "./project-setup.ts";
import type { RunRecord } from "./records.ts";
import { agentOf } from "./run-past.ts";
import { Store } from "./store.ts";

const refused = (error: MemoryError) =>
  error.reason === "notFound" ? Effect.fail(notFound("note")) : broken(error.message)(error.cause);

const emptyNote = wrongInput("A note needs some text.", "Write one sentence.");

/** The person's own folder of a project, for a look at the files that a note names. */
const projectOf = Effect.fnUntraced(function* (projectId: string) {
  const project: Project = { id: projectId, folder: yield* projectFolderOf(projectId) };
  return project;
});

/** The files of a run are in its own folder until the person takes them. */
const projectOfRun = ({ plan, folder }: RunRecord): Project => ({
  id: plan.projectId,
  folder: folder ?? plan.projectFolder,
});

const rowOf = ({ memory, uses, maybeOutdated, changedFiles }: ListedMemory): MemoryRow => ({
  memoryId: memory.id,
  kind: memory.kind,
  text: memory.text,
  by: memory.by,
  confirmed: memory.confirmed,
  maybeOutdated,
  changedFiles,
  files: memory.files.map(({ path }) => path),
  savedAt: memory.savedAt,
  source: memory.source,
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
  const all = yield* memory.list({ project }).pipe(Effect.catch(refused));
  const isOn = yield* memory.isOn({ project }).pipe(Effect.catch(refused));
  return { isOn, memories: all.map(rowOf) };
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
  const { projectId, kind, text, files, chatId } = input;
  const project = yield* projectOf(projectId);
  const source = { workId: null, runId: null, stepId: null, chatId };
  const [saved] = yield* (yield* ProjectMemory)
    .save({ project, notes: [{ kind, text, files, by: "person", source }] })
    .pipe(Effect.catch(refused));
  if (!saved) return yield* emptyNote;
  return { memoryId: saved.id };
});

/** Puts the person's own words in the place of a note. The text is then theirs, and confirmed. */
export const changeMemory = Effect.fn("changeMemory")(function* (input: {
  readonly projectId: string;
  readonly memoryId: string;
  readonly text: string;
  readonly files: readonly string[];
}) {
  const { projectId, memoryId, text, files } = input;
  if (text.trim() === "") return yield* emptyNote;
  const project = yield* projectOf(projectId);
  const changed = yield* (yield* ProjectMemory)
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

/** Keeps or drops notes. Only the person can, so nothing but the page may call this. */
export const decideMemory = Effect.fn("decideMemory")(function* (input: {
  readonly memoryIds: readonly string[];
  readonly keep: boolean;
}) {
  const memory = yield* ProjectMemory;
  const ids = input.memoryIds;
  yield* (input.keep ? memory.confirm({ ids }) : memory.drop({ ids })).pipe(Effect.catch(refused));
  return {};
});

/**
 * The notes of a step as they came out of it. What an agent wrote down as the person's words is still
 * the agent's report, and nobody has confirmed it.
 */
export const notesOf = (
  { plan }: Pick<RunRecord, "plan">,
  step: Step,
  { notes }: Pick<StepEnd, "notes">,
): readonly NoteView[] => {
  const agent = agentOf(step);
  if (agent === null) return [];
  return notes
    .filter(({ text }) => text.trim() !== "")
    .map(({ kind, text, files }) => ({
      memoryId: idOf(plan.projectId, { kind, text }),
      kind,
      text,
      by: agent,
      confirmed: false,
      files,
    }));
};

/** The step and the chat that a round ended in. */
const whereEnded = (run: RunRecord, events: readonly NumberedRunEvent[], stepId: string) => {
  const chats = events.flatMap(({ event }) =>
    (event.type === "stepStarted" || event.type === "agentRestarted") && event.stepId === stepId
      ? [event.chatId]
      : [],
  );
  return {
    step: run.plan.workflow.steps.find(({ id }) => id === stepId),
    chatId: chats.at(-1) ?? null,
  };
};

/**
 * Saves the notes of a step that has just ended, the last of these events. The same event a second
 * time changes nothing. A run goes on also when its notes cannot be saved.
 */
export const keepNotes = Effect.fn("keepNotes")(
  function* (runId: string, events: readonly NumberedRunEvent[]) {
    const last = events.at(-1)?.event;
    if (last?.type !== "stepEnded" || last.end.notes.length === 0) return;
    const run = yield* (yield* Store).run(runId);
    const { step, chatId } = whereEnded(run, events, last.stepId);
    if (!step) return;
    const source = { workId: run.workId, runId, stepId: step.id, chatId };
    const notes = notesOf(run, step, last.end).map((note) => ({ ...note, source }));
    yield* (yield* ProjectMemory).save({ project: projectOfRun(run), notes });
  },
  Effect.catch((error) => Effect.logWarning("The notes of a step are lost", { error })),
);

/** The notes that are in the memory now, each once. The person may have kept or dropped some. */
export const notesNow = Effect.fn("notesNow")(function* (
  run: RunRecord,
  notes: readonly NoteView[],
) {
  if (notes.length === 0) return notes;
  const all = yield* (yield* ProjectMemory)
    .list({ project: projectOfRun(run) })
    .pipe(Effect.catch(refused));
  const kept = new Map(all.map(({ memory }) => [memory.id, memory]));
  const once = new Map(notes.map((note) => [note.memoryId, note]));
  return [...once.values()].flatMap((note) => {
    const memory = kept.get(note.memoryId);
    return memory ? [{ ...note, text: memory.text, confirmed: memory.confirmed }] : [];
  });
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
  }));
  return { memoryGiven, memoryText: text, notSearched };
}, Effect.catch(wasGivenNothing));
