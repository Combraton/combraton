import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { layerEmpty, layerNotBuiltYet, ProjectMemory } from "../src/index.ts";

const project = { id: "project-1", folder: "/a/project" };
const question = { project, goal: "Mend the login", files: ["src/login.ts"], givenTo: null };

it.effect("says that memory is not built yet", () =>
  Effect.gen(function* () {
    const memory = yield* ProjectMemory;
    const error = yield* Effect.flip(memory.ask(question));
    expect(error).toMatchObject({ _tag: "MemoryError", reason: "notBuiltYet" });
  }).pipe(Effect.provide(layerNotBuiltYet)),
);

it.effect("the empty memory answers that there is nothing", () =>
  Effect.gen(function* () {
    const memory = yield* ProjectMemory;
    expect(yield* memory.ask(question)).toMatchObject({ items: [], notSearched: [], text: "" });
    expect(yield* memory.list({ project })).toEqual([]);
  }).pipe(Effect.provide(layerEmpty)),
);
