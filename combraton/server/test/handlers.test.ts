import { AgentId, builtInTemplates } from "@combraton/drawing";
import { calls } from "@combraton/drawing/views";
import { authors } from "@combraton/memory";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { makeTestPlace, projectId } from "./testkit.ts";

it.live("has a handler for every call and no other", () =>
  Effect.gen(function* () {
    const { whileOpen } = yield* makeTestPlace;
    const names = yield* whileOpen((server) => Effect.succeed(Object.keys(server)));
    expect(names.toSorted()).toEqual(Object.keys(calls).toSorted());
  }),
);

it.live("says that a call is not built yet, and what to do", () =>
  Effect.gen(function* () {
    const { whileOpen } = yield* makeTestPlace;
    const error = yield* whileOpen((server) => Effect.flip(server.compare({ workId: "work" })));
    expect(error).toMatchObject({
      reason: "notBuiltYet",
      message: "This part of Combraton is not built yet.",
      nextAction: "Use a normal chat for now.",
    });
  }),
);

it.live("lists the templates that come with the app", () =>
  Effect.gen(function* () {
    const { whileOpen } = yield* makeTestPlace;
    const { templates } = yield* whileOpen((server) => server.listTemplates({ projectId }));
    expect(templates).toEqual(builtInTemplates);
  }),
);

it("has the same agents in memory as in a drawing", () => {
  expect([...authors].toSorted()).toEqual(["person", ...AgentId.literals].toSorted());
});
