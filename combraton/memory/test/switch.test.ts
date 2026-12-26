import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ProjectMemory } from "../src/index.ts";
import { layerMemory, makeFolder, note, remember } from "./support.ts";

const texts = (all: readonly { readonly memory: { readonly text: string } }[]) =>
  all.map(({ memory }) => memory.text);

it.live("turned off, agents get nothing and add nothing, and the person still can", () =>
  Effect.gen(function* () {
    const database = `${yield* makeFolder}/memory.sqlite`;
    const project = { id: "project-1", folder: yield* makeFolder };
    const other = { ...project, id: "project-2" };
    const step = { runId: "run", stepId: "step", round: 1 };
    const question = { project, goal: "login", files: [], givenTo: null };
    yield* Effect.gen(function* () {
      const memory = yield* ProjectMemory;
      expect(yield* memory.isOn({ project })).toBe(true);
      yield* memory.save({ project, notes: [note("Login in two steps")] });
      yield* memory.save({ project: other, notes: [note("Login in one step")] });
      yield* memory.turn({ project, on: false });
      yield* memory.turn({ project, on: false });
    }).pipe(Effect.provide(layerMemory(database), { local: true }));

    // After a new start of the app.
    yield* Effect.gen(function* () {
      const memory = yield* ProjectMemory;
      expect(yield* memory.isOn({ project })).toBe(false);
      const nothing = {
        items: [],
        notSearched: ["Memory is turned off for this project."],
        confirmed: "",
        others: "",
        text: "",
      };
      expect(yield* memory.ask(question)).toEqual(nothing);
      expect(yield* memory.ask({ ...question, givenTo: step })).toEqual(nothing);
      expect(texts((yield* memory.ask({ ...question, project: other })).items)).toEqual([
        "Login in one step",
      ]);
      const notes = [note("Login is slow", { by: "claude" }), note("Login is blue")];
      expect((yield* memory.save({ project, notes })).map(({ text }) => text)).toEqual([
        "Login is blue",
      ]);
      expect(texts(yield* memory.list({ project }))).toEqual([
        "Login is blue",
        "Login in two steps",
      ]);

      yield* memory.turn({ project, on: true });
      expect(yield* memory.isOn({ project })).toBe(true);
      expect((yield* memory.ask(question)).items.length).toBe(2);
      // Nothing was written down about the step while memory was off.
      const shown = yield* Effect.flip(memory.show({ project, ...step }));
      expect(shown.reason).toBe("notFound");
    }).pipe(Effect.provide(layerMemory(database), { local: true }));
  }).pipe(Effect.scoped),
);

it.live("turned off in the middle, a round gets nothing, and what it was given stays to see", () =>
  Effect.gen(function* () {
    const { project, memory } = yield* remember(note("Login in two steps", { by: "codex" }));
    const step = { runId: "run", stepId: "step", round: 1 };
    const question = { project, goal: "login", files: [], givenTo: step };
    const given = yield* memory.ask(question);
    const ids = given.items.map((item) => item.memory.id);
    expect(ids).toHaveLength(1);
    yield* memory.turn({ project, on: false });
    expect((yield* memory.ask(question)).text).toBe("");
    const use = { by: "claude", ...step, workId: null, chatId: null } as const;
    yield* memory.recordUse({ project, ids, use: { how: "actedOn", ...use } });
    expect((yield* memory.list({ project }))[0]?.uses).toEqual([]);
    expect(yield* memory.show({ project, ...step })).toEqual(given);

    yield* memory.turn({ project, on: true });
    expect(yield* memory.ask(question)).toEqual(given);
  }).pipe(Effect.scoped, Effect.provide(layerMemory(":memory:"))),
);

it.live("turned off, an agent's note is kept only when the person asks for it", () =>
  Effect.gen(function* () {
    const { project, memory } = yield* remember();
    yield* memory.turn({ project, on: false });
    const notes = [note("Login is slow", { by: "claude" })];
    expect(yield* memory.save({ project, notes })).toEqual([]);
    const [kept] = yield* memory.save({ project, notes, personAsked: true });
    expect(kept).toMatchObject({ text: "Login is slow", by: "claude", confirmed: false });
  }).pipe(Effect.scoped, Effect.provide(layerMemory(":memory:"))),
);
