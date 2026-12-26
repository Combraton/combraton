import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import type * as Scope from "effect/Scope";

import type { Handlers } from "../src/index.ts";
import { ask, askAgain, good, isDrawn, says, watchRemoved } from "./drawing-agents.ts";
import { makeTestPlace, untilAtWork, watchUntil } from "./testkit.ts";

/** A place whose agents draw at once, and a person who writes in the chat of the first drawing. */
const makePlace = Effect.gen(function* () {
  const place = yield* makeTestPlace;
  const fs = yield* FileSystem.FileSystem;
  const { agents } = place;
  agents.answer = () => Effect.succeed(says(good));
  const nextRemoved = yield* watchRemoved(place);
  const folderOf = (at: number) => agents.asked[at]?.folder ?? "";
  const notes = () => `${folderOf(0)}/notes.md`;
  /** What the agent of the first drawing makes because the person asks for it there. */
  const personAsks = (chats: "chatsWithPerson" | "chatsAtWork" = "chatsWithPerson") =>
    Effect.suspend(() => {
      agents[chats].add("chat-1");
      return fs.writeFileString(notes(), "for me");
    }).pipe(Effect.orDie);
  /** Whether it is still there after another drawing and the archive, which look at every copy. */
  const isKept = Effect.fnUntraced(function* (server: Handlers, workId: string) {
    agents.answer = () => Effect.succeed(says(good));
    yield* askAgain(server, workId);
    yield* server.archiveWork({ workId, archived: true });
    expect(yield* nextRemoved).toBe(agents.asked.at(-1)?.folder);
    return (yield* fs.readFileString(notes())) === "for me";
  });
  return { place, agents, personAsks, isKept };
});
const run = <A, E>(test: Effect.Effect<A, E, FileSystem.FileSystem | Scope.Scope>) =>
  test.pipe(Effect.scoped, Effect.provide(NodeServices.layer));

describe("what a person asks for in the chat of a drawing stays", () => {
  it.live("when it became part of the turn that draws", () =>
    Effect.gen(function* () {
      const { place, agents, personAsks, isKept } = yield* makePlace;
      agents.answer = () => personAsks().pipe(Effect.as(says(good)));
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          yield* watchUntil(server, workId, isDrawn);
          expect(yield* isKept(server, workId)).toBe(true);
        }),
      );
    }).pipe(run),
  );

  it.live("when it was done between two answers of the agent that draws", () =>
    Effect.gen(function* () {
      const { place, agents, personAsks, isKept } = yield* makePlace;
      agents.answer = () =>
        agents.asked.length === 1
          ? Effect.succeed(says("No drawing."))
          : personAsks().pipe(Effect.as(says(good)));
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          yield* watchUntil(server, workId, isDrawn);
          expect(yield* isKept(server, workId)).toBe(true);
        }),
      );
    }).pipe(run),
  );

  it.live("when the app was stopped during the drawing", () =>
    Effect.gen(function* () {
      const { place, agents, personAsks, isKept } = yield* makePlace;
      agents.answer = () => Effect.never;
      const workId = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          yield* untilAtWork(server);
          yield* personAsks();
          return workId;
        }),
      );
      const kept = yield* place.whileOpen((server) => isKept(server, workId));
      expect(kept).toBe(true);
    }).pipe(run),
  );

  it.live("when it was done while the agent that drew was still being stopped", () =>
    Effect.gen(function* () {
      const { place, agents, personAsks, isKept } = yield* makePlace;
      agents.answer = () => Effect.never;
      const hasEnded = yield* Deferred.make<void>();
      const { stopStep } = place.steps;
      Object.assign(place.steps, {
        stopStep: (step: Parameters<typeof stopStep>[0]) =>
          stopStep(step).pipe(Effect.tap(() => Deferred.await(hasEnded))),
      });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          yield* untilAtWork(server);
          yield* server.stopDrawing({ workId });
          yield* personAsks();
          yield* Deferred.succeed(hasEnded, undefined);
          expect(yield* isKept(server, workId)).toBe(true);
        }),
      );
    }).pipe(run),
  );

  it.live.each(["chatsWithPerson", "chatsAtWork"] as const)(
    "when it begins while the app looks at the copy (%s)",
    (chats) =>
      Effect.gen(function* () {
        const { place, agents, isKept, personAsks } = yield* makePlace;
        const { changes } = place.folders;
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const { workId } = yield* ask(server);
            yield* watchUntil(server, workId, isDrawn);
            Object.assign(place.folders, {
              changes: (folder: string) =>
                changes(folder).pipe(
                  Effect.tap(() =>
                    folder === agents.asked[0]?.folder ? personAsks(chats) : Effect.void,
                  ),
                ),
            });
            expect(yield* isKept(server, workId)).toBe(true);
          }),
        );
      }).pipe(run),
  );
});
