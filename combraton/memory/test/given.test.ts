import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ProjectMemory } from "../src/index.ts";
import { layerMemory, makeFolder, note, put } from "./support.ts";

const inMemory = Effect.provide(layerMemory(":memory:"));
const makeProject = (id: string) => Effect.map(makeFolder, (folder) => ({ id, folder }));
const step = { runId: "run-1", stepId: "step-1" };

it.live("shows word for word what a step was given, after the memory has changed", () =>
  Effect.gen(function* () {
    const database = `${yield* makeFolder}/memory.sqlite`;
    const project = yield* makeProject("project-1");
    put(project, "a.ts", "a");
    const question = { project, goal: "login", files: ["../out"] };
    const given = yield* Effect.gen(function* () {
      const memory = yield* ProjectMemory;
      const notes = [note('Login "é" हिन्दी', { by: "claude", files: ["a.ts"] }), note("Login 2")];
      const saved = yield* memory.save({ project, notes });
      const first = yield* memory.ask({ ...question, givenTo: { ...step, round: 1 } });
      yield* memory.drop({ ids: saved.slice(1).map(({ id }) => id) });
      yield* memory.confirm({ ids: saved.slice(0, 1).map(({ id }) => id) });
      put(project, "a.ts", "changed");
      const second = yield* memory.ask({ ...question, givenTo: { ...step, round: 2 } });
      return { first, second };
    }).pipe(Effect.provide(layerMemory(database), { local: true }));
    expect([given.first.items.length, given.second.items.length]).toEqual([2, 1]);

    // After a new start of the app.
    yield* Effect.gen(function* () {
      const memory = yield* ProjectMemory;
      expect(yield* memory.show({ project, ...step, round: 1 })).toEqual(given.first);
      expect(yield* memory.show({ project, ...step, round: 2 })).toEqual(given.second);
      expect(given.first.items[1]?.memory.confirmed).toBe(false);
      const unknown = memory.show({ project, ...step, round: 3 });
      expect(yield* Effect.flip(unknown)).toMatchObject({ reason: "notFound" });
    }).pipe(Effect.provide(layerMemory(database), { local: true }));
  }).pipe(Effect.scoped),
);

it.live("keeps the last answer when a round is started again", () =>
  Effect.gen(function* () {
    const project = yield* makeProject("project-1");
    const memory = yield* ProjectMemory;
    const ask = memory.ask({ project, goal: "", files: [], givenTo: { ...step, round: 1 } });
    yield* ask;
    yield* memory.save({ project, notes: [note("Round down")] });
    const last = yield* ask;
    expect(last.items).toHaveLength(1);
    expect(yield* memory.show({ project, ...step, round: 1 })).toEqual(last);
  }).pipe(Effect.scoped, inMemory),
);

it.live("keeps two projects apart in every call", () =>
  Effect.gen(function* () {
    const one = yield* makeProject("project-1");
    // Even the same folder does not make two projects one.
    const two = { id: "project-2", folder: one.folder };
    const memory = yield* ProjectMemory;
    const [saved] = yield* memory.save({ project: one, notes: [note("Login", { files: ["a"] })] });
    const ids = [saved?.id ?? ""];
    yield* memory.ask({ project: one, goal: "login", files: [], givenTo: { ...step, round: 1 } });

    expect(yield* memory.list({ project: two })).toEqual([]);
    const asked = yield* memory.ask({ project: two, goal: "login", files: ["a"], givenTo: null });
    expect(asked).toEqual({ items: [], notSearched: [], text: "" });
    const use = { how: "given", by: "codex", workId: null, stepId: null, chatId: null } as const;
    const fails = [
      yield* Effect.flip(memory.check({ project: two, ids })),
      yield* Effect.flip(memory.show({ project: two, ...step, round: 1 })),
      yield* Effect.flip(memory.recordUse({ project: two, ids, use })),
    ];
    expect(fails.map((error) => error.reason)).toEqual(["notFound", "notFound", "notFound"]);
  }).pipe(Effect.scoped, inMemory),
);

it.live("lists who used a memory and how, the oldest use first", () =>
  Effect.gen(function* () {
    const project = yield* makeProject("project-1");
    const memory = yield* ProjectMemory;
    const saved = yield* memory.save({ project, notes: [note("One"), note("Two")] });
    const [one, two] = saved.map(({ id }) => id);
    const ids = [one ?? "", two ?? ""];
    const place = { workId: "work", stepId: "step", chatId: "chat" };
    yield* memory.recordUse({ project, ids, use: { how: "given", by: "claude", ...place } });
    const actedOn = { how: "actedOn", by: "codex", ...place, chatId: null } as const;
    yield* memory.recordUse({ project, ids: ids.slice(0, 1), use: actedOn });
    const unknown = memory.recordUse({ project, ids: [...ids, "unknown"], use: actedOn });
    expect(yield* Effect.flip(unknown)).toMatchObject({ reason: "notFound" });

    const at = expect.stringMatching(/^\d{4}-/);
    const listed = yield* memory.list({ project });
    expect(listed.map((entry) => [entry.memory.text, entry.uses])).toEqual([
      ["Two", [{ how: "given", by: "claude", ...place, at }]],
      [
        "One",
        [
          { how: "given", by: "claude", ...place, at },
          { ...actedOn, at },
        ],
      ],
    ]);
  }).pipe(Effect.scoped, inMemory),
);
