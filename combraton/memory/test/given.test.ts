import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ProjectMemory } from "../src/index.ts";
import { layerMemory, makeFolder, note, put, remember, wordsAsSaved } from "./support.ts";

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

it.live("gives a round that is started again the same answer, word for word", () =>
  Effect.gen(function* () {
    const project = yield* makeProject("project-1");
    const other = yield* makeProject("project-2");
    const memory = yield* ProjectMemory;
    const ask = (goal: string, round: number, where = project) =>
      memory.ask({ project: where, goal, files: [], givenTo: { ...step, round } });
    yield* memory.save({ project, notes: [note("Round down")] });
    const first = yield* ask("round", 1);
    yield* memory.drop({ ids: first.items.map((item) => item.memory.id) });
    yield* memory.save({ project, notes: [note("Round up")] });
    expect(yield* ask("another goal", 1)).toEqual(first);
    expect(yield* memory.show({ project, ...step, round: 1 })).toEqual(first);
    expect((yield* ask("round", 2)).items.map((item) => item.memory.text)).toEqual(["Round up"]);
    const nothing = yield* ask("round", 1, other);
    expect(nothing.items).toEqual([]);
    expect(yield* memory.show({ project: other, ...step, round: 1 })).toEqual(nothing);
    expect(yield* memory.show({ project, ...step, round: 1 })).toEqual(first);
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
    expect(asked).toMatchObject({ items: [], notSearched: [], text: "" });
    const use = {
      how: "given",
      by: "codex",
      workId: null,
      runId: null,
      stepId: null,
      round: null,
      chatId: null,
    } as const;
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
    const place = { workId: "work", runId: "run", stepId: "step", round: 1, chatId: "chat" };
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

it.live("keeps the same use once, and a use in another round, chat, run or work too", () =>
  Effect.gen(function* () {
    const project = yield* makeProject("project-1");
    const memory = yield* ProjectMemory;
    const ids = (yield* memory.save({ project, notes: [note("One")] })).map(({ id }) => id);
    const use = {
      how: "given",
      by: "claude",
      workId: "work",
      runId: "run",
      stepId: "step",
      chatId: null,
    } as const;
    const inRound = { ...use, round: 1 };
    const inChat = {
      ...use,
      how: "lookedUp",
      runId: null,
      stepId: null,
      round: null,
      chatId: "chat",
    } as const;
    const different = [
      inRound,
      { ...inRound, round: 2 },
      { ...inRound, workId: "other work" },
      { ...inRound, runId: "other run" },
      { ...inRound, by: "codex" as const },
      { ...inRound, how: "actedOn" as const },
      inChat,
      { ...inChat, chatId: "other chat" },
    ];
    for (const one of [...different, ...different]) {
      yield* memory.recordUse({ project, ids, use: one });
    }
    const [listed] = yield* memory.list({ project });
    expect(listed?.uses.map(({ at: _, ...rest }) => rest)).toEqual(different);
  }).pipe(Effect.scoped, inMemory),
);

it.live("leaves out what the person took away, also when another note tells the same words", () =>
  Effect.gen(function* () {
    const { project, memory, ask } = yield* remember(
      note("Round down", { by: "claude" }),
      note("Say lent", { by: "codex", quote: "We say lent.", source: { runId: "run-9" } }),
      note("Never say rented", { by: "codex", quote: "We say lent.", source: { runId: "run-9" } }),
      note("Tax is slow", { kind: "finding" }),
    );
    const all = (yield* ask("tax")).items;
    expect(all).toHaveLength(3);
    const gone = all.filter(({ memory: { text } }) => /down|rented|lent/.test(text));
    const words = yield* wordsAsSaved(project);
    const about = { project, goal: "tax", files: [], ...words };
    const without = gone.map(({ memory: { id } }) => id);
    const given = yield* memory.ask({ ...about, givenTo: null, without });
    expect(given.items.map((item) => item.memory.text)).toEqual(["Tax is slow"]);
    expect(given.text).not.toContain("lent");
    // Nobody is told that something is missing: the person wanted it so.
    expect(given.notSearched).toEqual([]);
  }).pipe(Effect.scoped, inMemory),
);
