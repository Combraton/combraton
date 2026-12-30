// A question to the whole workflow that the page sends again, because it lost the answer to it.
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import type { Handlers } from "../src/index.ts";
import { createWork, makeTestPlace, type TestPlace, watchUntil } from "./testkit.ts";

const questionId = "0b0f3c1e-7d2a-4c55-9a53-6f1f0c9d1a01";
const otherId = "0b0f3c1e-7d2a-4c55-9a53-6f1f0c9d1a02";
const words = "Why did the review send it back?";

/** Asks about one work, with the id that the page made for these words. */
const asking = (server: Handlers, workId: string) => (id: string) =>
  server.askWorkflow({ workId, words, by: null, questionId: id });

/** What came into the chats, in this order: how each one began, and what was written later. */
const idsIn = ({ agents: { talk } }: TestPlace) => ({
  begun: talk.begun.map((one) => one.questionId),
  written: talk.written.map((one) => one.questionId),
});

/** Every copy of the project waits from now on. `isAsked` is when the first one does. */
const slowCopies = Effect.fnUntraced(function* (place: TestPlace) {
  const { create } = place.folders;
  const isAsked = yield* Deferred.make<void>();
  const goesOn = yield* Deferred.make<void>();
  const slow: typeof create = (how) =>
    Deferred.succeed(isAsked, undefined).pipe(
      Effect.andThen(Deferred.await(goesOn)),
      Effect.andThen(create(how)),
    );
  Object.assign(place.folders, { create: slow });
  return { isAsked: Deferred.await(isAsked), goOn: Deferred.succeed(goesOn, undefined) };
});

describe("a question that comes twice", () => {
  it.live("is written once, and other words with another id are written too", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          const ask = asking(server, workId);
          const first = yield* ask(questionId);
          // It says that it had this one, so that the page does not wait for a turn that is over.
          const again = { ...first, wasThere: true };
          expect(yield* ask(questionId)).toEqual(again);
          expect(idsIn(place)).toEqual({ begun: [questionId], written: [] });

          // The same words, because the person really asks once more.
          expect(yield* ask(otherId)).toEqual(first);
          expect(yield* ask(otherId)).toEqual(again);
          expect(yield* ask(questionId)).toEqual(again);
          expect(idsIn(place)).toEqual({ begun: [questionId], written: [otherId] });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is written once when it comes again while the copy for it is still made", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          const twice = Effect.fnUntraced(function* (id: string) {
            const { isAsked, goOn } = yield* slowCopies(place);
            const ask = asking(server, workId)(id);
            const both = yield* Effect.forkChild(Effect.all([ask, ask], { concurrency: 2 }));
            yield* isAsked;
            yield* goOn;
            const [one, other] = yield* Fiber.join(both);
            expect(other).toEqual({ ...one, wasThere: true });
          });
          yield* twice(questionId);
          expect(idsIn(place)).toEqual({ begun: [questionId], written: [] });
          yield* twice(otherId);
          expect(idsIn(place)).toEqual({ begun: [questionId], written: [otherId] });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is written once when the first try was cut off while the copy was made", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          const { isAsked, goOn } = yield* slowCopies(place);
          const first = yield* Effect.forkChild(asking(server, workId)(questionId));
          yield* isAsked;
          const cut = yield* Effect.forkChild(Fiber.interrupt(first));
          yield* goOn;
          yield* Fiber.join(cut);
          const { chatId } = yield* asking(server, workId)(questionId);
          expect(idsIn(place)).toEqual({ begun: [questionId], written: [] });
          yield* watchUntil(server, workId, (work) => work.workflowChatId === chatId);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is known after a restart, and written again when its chat was deleted meanwhile", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { workId, chatId } = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const work = yield* createWork(server);
          const first = yield* asking(server, work.workId)(questionId);
          yield* asking(server, work.workId)(otherId);
          return { ...work, ...first };
        }),
      );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const ask = asking(server, workId);
          expect(yield* ask(questionId)).toEqual({ chatId, wasThere: true });
          expect(yield* ask(otherId)).toEqual({ chatId, wasThere: true });
          expect(idsIn(place)).toEqual({ begun: [questionId], written: [otherId] });

          place.agents.chatNames.delete(chatId);
          expect((yield* ask(questionId)).chatId).not.toBe(chatId);
          expect(idsIn(place)).toEqual({ begun: [questionId, questionId], written: [otherId] });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("counts only in the chat of its own work", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const [one, other] = [yield* createWork(server), yield* createWork(server)];
          yield* asking(server, one.workId)(questionId);
          yield* asking(server, other.workId)(questionId);
          expect(idsIn(place)).toEqual({ begun: [questionId, questionId], written: [] });
          yield* asking(server, other.workId)(otherId);
          yield* asking(server, one.workId)(otherId);
          expect(idsIn(place).written).toEqual([otherId, otherId]);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("has arrived, also when its agent is not ready any more or the work is put away", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          const by = { agent: "claude", model: null } as const;
          const ask = server.askWorkflow({ workId, words, by, questionId });
          const again = { ...(yield* ask), wasThere: true };
          place.agents.ready = [];
          expect(yield* ask).toEqual(again);
          yield* server.archiveWork({ workId, archived: true });
          expect(yield* ask).toEqual(again);
          expect(idsIn(place)).toEqual({ begun: [questionId], written: [] });
        }),
      );
    }).pipe(Effect.scoped),
  );
});
