import { builtInTemplates } from "@combraton/drawing";
import { calls, NoteAuthor } from "@combraton/drawing/views";
import { authors } from "@combraton/memory";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { makeTestPlace, projectId } from "./testkit.ts";

it.live("has a handler for every call but the four about Telegram, and no other", () =>
  Effect.gen(function* () {
    const { whileOpen } = yield* makeTestPlace;
    const names = yield* whileOpen((server) => Effect.succeed(Object.keys(server)));
    const telegram = [
      "allowTelegramAccount",
      "connectTelegram",
      "disconnectTelegram",
      "watchTelegram",
    ];
    expect([...names, ...telegram].toSorted()).toEqual(Object.keys(calls).toSorted());
  }),
);

it.live("lists the templates that come with the app", () =>
  Effect.gen(function* () {
    const { whileOpen } = yield* makeTestPlace;
    const { templates } = yield* whileOpen((server) => server.listTemplates({ projectId }));
    expect(templates).toEqual(builtInTemplates);
  }),
);

it("has the same authors in memory as on the screen", () => {
  expect([...authors].toSorted()).toEqual(NoteAuthor.literals.toSorted());
});
