import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { makeAsk, makeShow } from "./ask.ts";
import { noteNotFound, now, saying } from "./errors.ts";
import { makeProjectFiles } from "./files.ts";
import { type FreshnessOf, makeFreshnessOf } from "./freshness.ts";
import { ProjectMemory } from "./memory.ts";
import { makeStore, type Store } from "./store.ts";
import { makeChange, makeSave } from "./writing.ts";

type Service = ProjectMemory["Service"];

/** Fails when one of the ids is not among those found, so that nothing is done by half. */
const needAll = (ids: readonly string[], found: readonly { readonly id: string }[]) => {
  const there = new Set(found.map(({ id }) => id));
  return ids.every((id) => there.has(id)) ? Effect.void : Effect.fail(noteNotFound());
};

const makeReading = (
  store: Store,
  freshnessOf: FreshnessOf,
): Pick<Service, "check" | "list" | "hasNotes" | "find"> => ({
  check: Effect.fn("combraton.memory.check")(function* ({ project, ids }) {
    const memories = yield* store.withIds(project.id, ids);
    yield* needAll(ids, memories);
    const all = yield* freshnessOf(project.folder, memories);
    return all.map(({ memory, ...freshness }) => ({ id: memory.id, ...freshness }));
  }, saying("The notes could not be checked.")),
  list: Effect.fn("combraton.memory.list")(function* ({ project, runFolders }) {
    const uses = yield* store.uses(project.id);
    const all = yield* freshnessOf(project.folder, yield* store.all(project.id), runFolders);
    return all.map((entry) => ({ ...entry, uses: uses(entry.memory.id) }));
  }, saying("The memory could not be read.")),
  hasNotes: Effect.fn("combraton.memory.hasNotes")(
    ({ projectId }) => store.hasNotes(projectId),
    saying("The memory could not be read."),
  ),
  find: Effect.fn("combraton.memory.find")(
    ({ ids }) => store.find(ids),
    saying("The memory could not be read."),
  ),
});

const makeSwitch = (store: Store): Pick<Service, "isOn" | "turn"> => ({
  isOn: Effect.fn("combraton.memory.isOn")(
    ({ project }) => store.isOn(project.id),
    saying("The memory could not be read."),
  ),
  turn: Effect.fn("combraton.memory.turn")(
    ({ project, on }) => Effect.asVoid(store.turn(project.id, on)),
    saying("The memory could not be turned on or off."),
  ),
});

const makeDeciding = (store: Store): Pick<Service, "confirm" | "drop" | "recordUse"> => {
  const { withTransaction } = store.sql;
  return {
    confirm: Effect.fn("combraton.memory.confirm")(
      function* ({ ids }) {
        yield* needAll(ids, yield* store.confirm(ids));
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
        if (!(yield* store.isOn(project.id))) return;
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
    change: makeChange(store, files),
    ask: makeAsk(store, files, freshnessOf),
    show: makeShow(store),
    ...makeReading(store, freshnessOf),
    ...makeDeciding(store),
    ...makeSwitch(store),
  });
});

/** The memory of the app. It needs our database with the tables of `migrations`, and the disk. */
export const layer = Layer.effect(ProjectMemory, make);
