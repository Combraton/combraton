import { RunnerError } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import type { Handlers } from "../src/index.ts";
import { ask, askAgain, good, isDrawn, says, watchRemoved } from "./drawing-agents.ts";
import { makeTestPlace, untilAtWork, watchUntil } from "./testkit.ts";

/** A place whose agents draw at once, and what a test asks about their copies. */
const makePlace = Effect.gen(function* () {
  const place = yield* makeTestPlace;
  const fs = yield* FileSystem.FileSystem;
  place.agents.answer = () => Effect.succeed(says(good));
  const nextRemoved = yield* watchRemoved(place);
  const folderOf = (at: number) => place.agents.asked[at]?.folder ?? "";
  const drawn = Effect.fnUntraced(function* (server: Handlers) {
    const { workId } = yield* ask(server);
    yield* watchUntil(server, workId, isDrawn);
    return workId;
  });
  return { place, fs, nextRemoved, folderOf, drawn };
});
const run = <A, E>(test: Effect.Effect<A, E, FileSystem.FileSystem>) =>
  test.pipe(Effect.provide(NodeServices.layer));

describe("the copy of a drawing stays", () => {
  it.live("when the person changed something in it", () =>
    Effect.gen(function* () {
      const { place, fs, nextRemoved, folderOf, drawn } = yield* makePlace;
      const mine = () => fs.readFileString(`${folderOf(0)}/mine.ts`);
      const workId = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const id = yield* drawn(server);
          yield* fs.writeFileString(`${folderOf(0)}/mine.ts`, "by me");
          yield* askAgain(server, id);
          yield* askAgain(server, id);
          // Each looks at all older ones, so the first was looked at twice.
          expect(yield* nextRemoved).toBe(folderOf(1));
          yield* server.archiveWork({ workId: id, archived: true });
          expect(yield* nextRemoved).toBe(folderOf(2));
          expect(yield* mine()).toBe("by me");
          return id;
        }),
      );
      yield* place.whileOpen((server) => server.archiveWork({ workId, archived: true }));
      expect(yield* mine()).toBe("by me");
    }).pipe(Effect.scoped, run),
  );

  it.live("as long as an agent works in its chat for the person", () =>
    Effect.gen(function* () {
      const { place, fs, nextRemoved, folderOf, drawn } = yield* makePlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const workId = yield* drawn(server);
          place.agents.chatsAtWork.add("chat-1");
          yield* askAgain(server, workId);
          yield* askAgain(server, workId);
          expect(yield* nextRemoved).toBe(folderOf(1));
          expect(yield* fs.exists(folderOf(0))).toBe(true);
          place.agents.chatsAtWork.clear();
          yield* askAgain(server, workId);
          expect(yield* nextRemoved).toBe(folderOf(0));
          expect(yield* nextRemoved).toBe(folderOf(2));
        }),
      );
    }).pipe(Effect.scoped, run),
  );

  it.live("but not for what the agent did before it was stopped", () =>
    Effect.gen(function* () {
      const { place, fs, nextRemoved, folderOf } = yield* makePlace;
      const hasWritten = yield* Deferred.make<void>();
      place.agents.answer = ({ folder }) =>
        fs
          .writeFileString(`${folder}/login.ts`, "by the agent")
          .pipe(
            Effect.orDie,
            Effect.andThen(Deferred.succeed(hasWritten, undefined)),
            Effect.andThen(Effect.never),
          );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          yield* untilAtWork(server);
          yield* Deferred.await(hasWritten);
          yield* server.stopDrawing({ workId });
          yield* server.archiveWork({ workId, archived: true });
          expect(yield* nextRemoved).toBe(folderOf(0));
          expect(yield* fs.exists(folderOf(0))).toBe(false);
        }),
      );
    }).pipe(Effect.scoped, run),
  );

  it.live("and is not put back while an agent works in its chat for the person", () =>
    Effect.gen(function* () {
      const { place, fs, folderOf } = yield* makePlace;
      place.agents.answer = ({ folder }) =>
        fs.writeFileString(`${folder}/login.ts`, "by me").pipe(Effect.orDie, Effect.as(says(good)));
      place.agents.chatsAtWork.add("chat-1");
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          yield* watchUntil(server, workId, isDrawn);
        }),
      );
      expect(yield* fs.readFileString(`${folderOf(0)}/login.ts`)).toBe("by me");
    }).pipe(Effect.scoped, run),
  );
});

it.live("a copy that could not be removed is tried again after the next start", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const { remove } = place.folders;
    let isInUse = true;
    const inUse = new RunnerError({ why: "failed", message: "It is in use." });
    const nextTried = yield* watchRemoved(place, (folder) =>
      isInUse ? Effect.fail(inUse) : remove(folder),
    );
    place.agents.answer = () => Effect.succeed(says(good));
    const fs = yield* FileSystem.FileSystem;
    const areThere = () => Effect.forEach(place.agents.asked, ({ folder }) => fs.exists(folder));
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId } = yield* ask(server);
        yield* watchUntil(server, workId, isDrawn);
        yield* askAgain(server, workId);
        yield* nextTried;
      }),
    );
    expect(yield* areThere()).toEqual([true, true]);
    isInUse = false;
    yield* place.whileOpen(() => nextTried);
    // The newest one stays as long as the work is not put away.
    expect(yield* areThere()).toEqual([false, true]);
  }).pipe(Effect.scoped, run),
);
