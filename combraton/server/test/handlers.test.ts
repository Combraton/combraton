import { AgentId } from "@combraton/drawing";
import { calls } from "@combraton/drawing/views";
import { authors } from "@combraton/memory";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { makeHandlers } from "../src/handlers.ts";
import { CombratonServer, layer } from "../src/index.ts";

it.effect("has a handler for every call and no other", () =>
  Effect.gen(function* () {
    expect(Object.keys(yield* makeHandlers).toSorted()).toEqual(Object.keys(calls).toSorted());
  }),
);

it.effect("says that a call is not built yet, and what to do", () =>
  Effect.gen(function* () {
    const server = yield* CombratonServer;
    const error = yield* Effect.flip(server.getProject({ projectId: "project-1" }));
    expect(error).toMatchObject({
      reason: "notBuiltYet",
      message: "This part of Combraton is not built yet.",
      nextAction: "Use a normal chat for now.",
    });
  }).pipe(Effect.provide(layer)),
);

it("has the same agents in memory as in a drawing", () => {
  expect([...authors].toSorted()).toEqual(["person", ...AgentId.literals].toSorted());
});
