import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ProjectMemory } from "../src/index.ts";
import { layerMemory, makeFolder, note } from "./support.ts";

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
      // What the step was given then does not change.
      expect(yield* memory.show({ project, ...step })).toEqual(nothing);
    }).pipe(Effect.provide(layerMemory(database), { local: true }));
  }).pipe(Effect.scoped),
);
