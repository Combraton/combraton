// A person can ask while an agent still draws. The agent of the chat must not go on without the drawing.
import { withDrawingCame } from "@combraton/drawing/workflow-chat";
import { expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import { type Handlers, WorkflowReading } from "../src/index.ts";
import { ask, good, isDrawn, says } from "./drawing-agents.ts";
import { createWork, makeTestPlace, watchUntil } from "./testkit.ts";

// A place whose agent draws only when it is told to.
const slowPlace = Effect.gen(function* () {
  const place = yield* makeTestPlace;
  const mayAnswer = yield* Deferred.make<void>();
  place.agents.answer = () => Effect.as(Deferred.await(mayAnswer), says(good));
  const drawingComes = Effect.fnUntraced(function* (server: Handlers, workId: string) {
    yield* Deferred.succeed(mayAnswer, undefined);
    yield* watchUntil(server, workId, isDrawn);
  });
  const written = () => place.agents.talk.written.map(({ text }) => text);
  return { place, talk: place.agents.talk, drawingComes, written };
});

it.live("the agent of the chat is told once that the drawing came, with the next words", () =>
  Effect.gen(function* () {
    const { place, talk, drawingComes, written } = yield* slowPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId } = yield* ask(server);
        const say = (words: string) => server.askWorkflow({ workId, words, by: null });
        const { chatId } = yield* say("What will it have?");
        expect(talk.begun[0]?.text).toContain("# The drawing\nThere is none yet.");
        // It is still not there, so there is nothing to tell.
        yield* say("And now?");

        yield* drawingComes(server, workId);
        const read = yield* WorkflowReading;
        expect(yield* read.drawing(chatId, {})).toContain('"id": "review"');
        yield* say("Is it there?");
        yield* say("What is in it?");
        expect(written()).toEqual(["And now?", withDrawingCame("Is it there?"), "What is in it?"]);
      }),
    );
  }).pipe(Effect.scoped),
);

it.live("words that did not reach the chat tell it nothing, so the next ones still do", () =>
  Effect.gen(function* () {
    const { place, talk, drawingComes, written } = yield* slowPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId } = yield* ask(server);
        const say = (words: string) => server.askWorkflow({ workId, words, by: null });
        yield* say("What will it have?");
        yield* drawingComes(server, workId);
        talk.isClosed = true;
        yield* Effect.flip(say("Is it there?"));
        talk.isClosed = false;
        yield* say("Is it there?");
        yield* say("What is in it?");
        expect(written()).toEqual([withDrawingCame("Is it there?"), "What is in it?"]);
      }),
    );
  }).pipe(Effect.scoped),
);

it.live("of two questions at once only the first one tells it", () =>
  Effect.gen(function* () {
    const { place, drawingComes, written } = yield* slowPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId } = yield* ask(server);
        const say = (words: string) => server.askWorkflow({ workId, words, by: null });
        yield* say("What will it have?");
        yield* drawingComes(server, workId);
        yield* Effect.all([say("One"), say("Two")], { concurrency: "unbounded" });
        expect(written()).toEqual([withDrawingCame("One"), "Two"]);
      }),
    );
  }).pipe(Effect.scoped),
);

it.live("a chat that began with a drawing gets only the words of the person", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId } = yield* createWork(server);
        yield* server.askWorkflow({ workId, words: "Why?", by: null });
        yield* server.askWorkflow({ workId, words: "And then?", by: null });
      }),
    );
    expect(place.agents.talk.written.map(({ text }) => text)).toEqual(["And then?"]);
  }).pipe(Effect.scoped),
);
