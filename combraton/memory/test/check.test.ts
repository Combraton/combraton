import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { type Project, ProjectMemory } from "../src/index.ts";
import {
  filesRead,
  layerMemory,
  link,
  makeFolder,
  note,
  put,
  putAtTheSameTime,
  remove,
} from "./support.ts";

const inMemory = Effect.provide(layerMemory(":memory:"));

/** A project with the files `a.ts` and `b.ts`, and one note about each and one about neither. */
const twoNotes = Effect.gen(function* () {
  const project = { id: "project-1", folder: yield* makeFolder };
  put(project, "a.ts", "a");
  put(project, "b.ts", "b");
  const memory = yield* ProjectMemory;
  const saved = yield* memory.save({
    project,
    notes: [
      note("About a", { files: ["a.ts", "not-there-yet.ts"] }),
      note("About b", { files: ["b.ts"] }),
      note("About nothing"),
    ],
  });
  const ids = saved.map(({ id }) => id);
  const changed = (where: Project = project) =>
    Effect.map(memory.check({ project: where, ids }), (all) =>
      all.map((one) => (one.maybeOutdated ? one.changedFiles : "fresh")),
    );
  return { project, memory, ids, changed };
});

it.live("marks only the memories that name a changed file", () =>
  Effect.gen(function* () {
    const { project, changed } = yield* twoNotes;
    expect(yield* changed()).toEqual(["fresh", "fresh", "fresh"]);
    put(project, "licence.txt", "new");
    put(project, "not-there-yet.ts", "now it is");
    expect(yield* changed()).toEqual(["fresh", "fresh", "fresh"]);
    put(project, "a.ts", "A", 30);
    expect(yield* changed()).toEqual([["a.ts"], "fresh", "fresh"]);
    put(project, "a.ts", "a", 20);
    remove(project, "b.ts");
    expect(yield* changed()).toEqual(["fresh", ["b.ts"], "fresh"]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("sees a quick second change that keeps the size and the time", () =>
  Effect.gen(function* () {
    const { project, changed } = yield* twoNotes;
    put(project, "a.ts", "1", 0);
    expect(yield* changed()).toEqual([["a.ts"], "fresh", "fresh"]);
    putAtTheSameTime(project, "a.ts", "a");
    expect(yield* changed()).toEqual(["fresh", "fresh", "fresh"]);
    putAtTheSameTime(project, "a.ts", "2");
    expect(yield* changed()).toEqual([["a.ts"], "fresh", "fresh"]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("reads a file again only when it looks changed", () =>
  Effect.gen(function* () {
    const { project, changed } = yield* twoNotes;
    filesRead.length = 0;
    yield* changed();
    yield* changed();
    expect(filesRead).toEqual([]);
    put(project, "b.ts", "b", 10);
    yield* changed();
    yield* changed();
    expect(filesRead).toEqual([`${project.folder}/b.ts`]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("looks in the folder that the call names", () =>
  Effect.gen(function* () {
    const { project, memory, changed } = yield* twoNotes;
    const runFolder = { ...project, folder: yield* makeFolder };
    put(runFolder, "a.ts", "changed in the run");
    put(runFolder, "b.ts", "b");
    expect(yield* changed(runFolder)).toEqual([["a.ts"], "fresh", "fresh"]);
    expect(yield* changed()).toEqual(["fresh", "fresh", "fresh"]);
    expect(yield* memory.list({ project: runFolder })).toHaveLength(3);
  }).pipe(Effect.scoped, inMemory),
);

it.live("reads nothing outside when a file has become a link that leads out", () =>
  Effect.gen(function* () {
    const { project, changed } = yield* twoNotes;
    const other = { id: "other", folder: yield* makeFolder };
    put(other, "a.ts", "a");
    remove(project, "a.ts");
    link(project, "a.ts", `${other.folder}/a.ts`);
    filesRead.length = 0;
    expect(yield* changed()).toEqual([["a.ts"], "fresh", "fresh"]);
    expect(filesRead).toEqual([]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("answers in the order of the question, and fails for an id it does not know", () =>
  Effect.gen(function* () {
    const { project, memory, ids } = yield* twoNotes;
    const reversed = ids.toReversed();
    const answer = yield* memory.check({ project, ids: reversed });
    expect(answer.map(({ id }) => id)).toEqual(reversed);
    const unknown = memory.check({ project, ids: ["unknown"] });
    expect(yield* Effect.flip(unknown)).toMatchObject({ reason: "notFound" });
  }).pipe(Effect.scoped, inMemory),
);
