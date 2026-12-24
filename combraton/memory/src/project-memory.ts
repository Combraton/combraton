import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { makeAsk, makeShow } from "./ask.ts";
import { now, notFound, saying } from "./errors.ts";
import { makeProjectFiles, type ProjectFiles } from "./files.ts";
import { type FreshnessOf, makeFreshnessOf } from "./freshness.ts";
import { ProjectMemory } from "./memory.ts";
import { makeStore, type Store } from "./store.ts";

type Service = ProjectMemory["Service"];

/** Fails when one of the ids is not among those found, so that nothing is done by half. */
const needAll = (ids: readonly string[], found: readonly { readonly id: string }[]) => {
  const there = new Set(found.map(({ id }) => id));
  return ids.every((id) => there.has(id))
    ? Effect.void
    : Effect.fail(notFound("This note is not in the memory."));
};

const makeSave = (store: Store, files: ProjectFiles): Service["save"] =>
  Effect.fn("combraton.memory.save")(function* ({ project, notes }) {
    const ready = yield* Effect.forEach(
      notes.filter((note) => note.text.trim() !== ""),
      Effect.fnUntraced(function* (note) {
        const inside = yield* files.insidePaths(project.folder, note.files);
        const hashes = yield* files.fingerprints(project.folder, inside);
        const kept = Array.from(hashes, ([path, hash]) => ({ path, hash }));
        return { ...note, text: note.text.trim(), files: kept };
      }),
    );
    const ids = yield* store.write(project.id, ready, yield* now);
    const kept = new Set((yield* store.kept(ids)).map(({ id }) => id));
    return (yield* store.withIds(project.id, ids)).filter(({ id }) => kept.has(id));
  }, saying("The notes could not be saved."));

const makeReading = (store: Store, freshnessOf: FreshnessOf): Pick<Service, "check" | "list"> => ({
  check: Effect.fn("combraton.memory.check")(function* ({ project, ids }) {
    const memories = yield* store.withIds(project.id, ids);
    yield* needAll(ids, memories);
    const all = yield* freshnessOf(project.folder, memories);
    return all.map(({ memory, ...freshness }) => ({ id: memory.id, ...freshness }));
  }, saying("The notes could not be checked.")),
  list: Effect.fn("combraton.memory.list")(function* ({ project }) {
    const uses = yield* store.uses(project.id);
    const all = yield* freshnessOf(project.folder, yield* store.all(project.id));
    return all.map((entry) => ({ ...entry, uses: uses(entry.memory.id) }));
  }, saying("The memory could not be read.")),
});

const makeDeciding = (store: Store): Pick<Service, "confirm" | "drop" | "recordUse"> => {
  const { withTransaction } = store.sql;
  return {
    confirm: Effect.fn("combraton.memory.confirm")(
      function* ({ ids }) {
        yield* needAll(ids, yield* store.kept(ids));
        yield* store.confirm(ids);
      },
      withTransaction,
      saying("The notes could not be confirmed."),
    ),
    drop: Effect.fn("combraton.memory.drop")(
      function* ({ ids }) {
        yield* needAll(ids, yield* store.drop(ids, yield* now));
      },
      withTransaction,
      saying("The notes could not be dropped."),
    ),
    recordUse: Effect.fn("combraton.memory.recordUse")(
      function* ({ project, ids, use }) {
        yield* needAll(ids, yield* store.withIds(project.id, ids));
        yield* store.addUse(new Set(ids), { ...use, at: yield* now });
      },
      withTransaction,
      saying("The use of the notes could not be kept."),
    ),
  };
};

const make = Effect.gen(function* () {
  const store = yield* makeStore;
  const files = yield* makeProjectFiles;
  const freshnessOf = makeFreshnessOf(files);
  return ProjectMemory.of({
    save: makeSave(store, files),
    ask: makeAsk(store, files, freshnessOf),
    show: makeShow(store),
    ...makeReading(store, freshnessOf),
    ...makeDeciding(store),
  });
});

/** The memory of the app. It needs our database with the tables of `migrations`, and the disk. */
export const layer = Layer.effect(ProjectMemory, make);
