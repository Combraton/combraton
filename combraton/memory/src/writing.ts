import * as Effect from "effect/Effect";

import { noteNotFound, now, saying } from "./errors.ts";
import type { ProjectFiles } from "./files.ts";
import { MemoryError, type NewMemory, type ProjectMemory } from "./memory.ts";
import type { NoteToWrite, Store } from "./store.ts";

type Service = ProjectMemory["Service"];

/** The text and the files of a note as they are kept, with the fingerprints of now. */
const makeReady = Effect.fn("combraton.memory.makeReady")(function* (
  { insidePaths, fingerprints }: ProjectFiles,
  folder: string,
  note: Pick<NewMemory, "text" | "files">,
) {
  const hashes = yield* fingerprints(folder, yield* insidePaths(folder, note.files));
  return { text: note.text.trim(), files: Array.from(hashes, ([path, hash]) => ({ path, hash })) };
});

/** The memories with these ids that are in use, in this order. */
const inUse = Effect.fn("combraton.memory.inUse")(function* (
  store: Store,
  projectId: string,
  ids: readonly string[],
) {
  const kept = new Set((yield* store.kept(ids)).map(({ id }) => id));
  return (yield* store.withIds(projectId, ids)).filter(({ id }) => kept.has(id));
});

/** Makes `save`: keeps all of the notes or none. */
export const makeSave = (store: Store, files: ProjectFiles): Service["save"] =>
  Effect.fn("combraton.memory.save")(function* ({
    project,
    notes,
    personAsked = false,
    doneRun = null,
    unsureSteps = [],
  }) {
    const isOn = personAsked || (yield* store.isOn(project.id));
    const ready = yield* Effect.forEach(
      notes.filter(({ text, by }) => text.trim() !== "" && (isOn || by === "person")),
      (note) =>
        Effect.map(makeReady(files, project.folder, note), (kept) => ({ ...note, ...kept })),
    );
    const ids = yield* store.write(project.id, ready, yield* now, { doneRun, unsureSteps });
    return yield* inUse(store, project.id, ids);
  }, saying("The notes could not be saved."));

/** Makes `change`: the person's new text takes the place of a note. */
export const makeChange = (store: Store, files: ProjectFiles): Service["change"] => {
  const replace = Effect.fn("combraton.memory.replace")(
    function* (
      projectId: string,
      id: string,
      ready: Pick<NoteToWrite, "text" | "files">,
      at: string,
    ) {
      const [old] = yield* inUse(store, projectId, [id]);
      if (!old) return yield* noteNotFound();
      const note = { kind: old.kind, source: old.source, by: "person" as const, ...ready };
      const [changed] = yield* inUse(store, projectId, yield* store.write(projectId, [note], at));
      if (!changed) return yield* noteNotFound();
      // Another spelling is the same note, and has the same id.
      if (changed.id !== id) yield* store.replace(id, changed.id, at);
      return changed;
    },
    // The new text is there and the old one is dropped, or neither.
    store.sql.withTransaction,
  );

  return Effect.fn("combraton.memory.change")(function* ({ project, id, ...note }) {
    if (note.text.trim() === "") {
      return yield* new MemoryError({ reason: "failed", message: "A note needs some text." });
    }
    return yield* replace(
      project.id,
      id,
      yield* makeReady(files, project.folder, note),
      yield* now,
    );
  }, saying("The note could not be changed."));
};
