// What the person writes or chooses later in a run belongs to the quotes that it has already.
import type { StepEnd } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ended, started, workflow } from "./examples.ts";
import { build, finished, memoryOf, noted } from "./path-notes.ts";
import { goal, makeTestPlace, pushAll, runStateIs, startWork, watchUntil } from "./testkit.ts";

it.live("a quote gets what the person writes later in the same run, or goes away", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        const notes = [noted("MySQL it is", "Use MySQL for everything.")];
        const quoteAfter = Effect.fnUntraced(function* (
          round: number,
          text: string,
          change: Partial<StepEnd> = {},
        ) {
          const end = ended("build", { ...change, personSaid: [{ text }] }, round);
          yield* pushAll(place, runId, [started("build", round), end]);
          // The notes are saved before the pages hear of the end.
          yield* watchUntil(server, workId, ({ runs }) =>
            (runs[0]?.steps ?? []).some((step) => step.round === round && step.state === "done"),
          );
          return (yield* memoryOf(server)).map((note) => note.quote);
        });
        const first = `${goal} [Later:] Use MySQL for everything.`;
        expect(yield* quoteAfter(1, "Use MySQL for everything.", { notes })).toEqual([first]);
        const second = `${first} [Later:] Stop, I meant Postgres.`;
        expect(yield* quoteAfter(2, "Stop, I meant Postgres.")).toEqual([second]);
        expect(yield* quoteAfter(3, "a".repeat(1500))).toEqual([undefined]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live.each([
  ["first", ["Use the tabs.", ""]],
  ["second", ["", "Use the tabs."]],
] as const)("a note that two steps write keeps the quote of the %s", ([, quotes]) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        const [one, two] = quotes.map((quote) => [noted("Tabs", quote)]);
        const personSaid = [{ text: "Use the tabs." }];
        yield* pushAll(place, runId, [
          ...build({ notes: one ?? [], personSaid }),
          started("review"),
          ended("review", { notes: two ?? [] }),
          finished,
        ]);
        yield* watchUntil(server, workId, runStateIs("done"));
        const quote = `${goal} [Later:] Use the tabs.`;
        expect(yield* memoryOf(server)).toMatchObject([{ text: "Tabs", quote }]);
        expect((yield* server.receipt({ runId })).decisions).toMatchObject([{ quote }]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live(
  "a run in which an agent asked in its own words has no quote, nor has its second path",
  () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { runId, workId } = yield* startWork(server);
          const chat = { requestId: "r", stepId: "build", chatId: "chat-build" };
          // Nobody here knows what the person said in that chat.
          yield* pushAll(place, runId, [
            started("build"),
            { type: "agentAsked", ...chat, title: "Which database?" },
            { type: "agentAnswered", requestId: "r" },
            ended("build", { notes: [noted("First path", goal)] }),
            finished,
          ]);
          yield* watchUntil(server, workId, runStateIs("done"));
          const how = {
            stepId: "build",
            kind: "redo",
            note: "Look again please.",
            by: null,
          } as const;
          const second = yield* server.branchFrom({ runId, ...how });
          const notes = [noted("Second path", "Look again please.")];
          yield* pushAll(place, second.runId, [...build({ notes }), finished]);
          yield* watchUntil(server, workId, ({ runs }) => runs[1]?.state === "done");
          const saved = yield* memoryOf(server);
          const quotes = saved.map(({ text, quote = "none" }) => [text, quote]);
          expect(Object.fromEntries(quotes)).toEqual({
            "First path": "none",
            "Second path": "none",
          });
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("the answer to a drawn question stands in the quote, and a note sent back is typed", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        const question = workflow.steps.find(({ kind }) => kind === "question");
        if (question?.kind !== "question") throw new Error("The example has no question.");
        const request = { requestId: "r", stepId: question.id };
        const note = "Keep the old page.";
        yield* pushAll(place, runId, [
          ...build({ notes: [noted("The rule", goal)] }),
          { type: "sentBack", from: "review", to: "build", round: 2, note, personSays: note },
          started("build", 2),
          ended("build", {}, 2),
          { type: "asked", ...request },
          { type: "answered", ...request, answer: { kind: "choose", index: 0 } },
          finished,
        ]);
        yield* watchUntil(server, workId, runStateIs("done"));
        yield* server.receipt({ runId });
        const quote = `${goal} [Later:] ${note} [Asked: ${question.question} Chose: ${question.answers[0]?.say}]`;
        expect(yield* memoryOf(server)).toMatchObject([{ text: "The rule", quote }]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
