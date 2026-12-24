import * as NodeServices from "@effect/platform-node/NodeServices";
import { RunnerError } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Queue from "effect/Queue";
import type * as Scope from "effect/Scope";
import type { Handlers } from "../src/index.ts";
import { ask, drawnWith, good, isDrawn, says, wrong } from "./drawing-agents.ts";
import { makeTestPlace, projectId, type TestPlace, untilAtWork, watchUntil } from "./testkit.ts";

const scoped = <A, E>(test: Effect.Effect<A, E, FileSystem.FileSystem | Scope.Scope>) =>
  test.pipe(Effect.scoped, Effect.provide(NodeServices.layer));

/** Tells of each folder that somebody wants to remove, as soon as that is done. */
const watchRemoved = Effect.fnUntraced(function* (
  place: TestPlace,
  remove: TestPlace["folders"]["remove"] = place.folders.remove,
) {
  const removed = yield* Queue.unbounded<string>();
  Object.assign(place.folders, {
    remove: (folder: string) => remove(folder).pipe(Effect.ensuring(Queue.offer(removed, folder))),
  });
  return Queue.take(removed);
});

/** Asks for a change and waits until it is there. */
const askAgain = Effect.fnUntraced(function* (server: Handlers, workId: string) {
  yield* server.askForChange({ workId, words: "Shorter" });
  yield* watchUntil(server, workId, isDrawn);
});

describe("the copy of the project that an agent draws in", () => {
  it.live("is as it was for each answer, whatever the agent changed", () =>
    scoped(
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const fs = yield* FileSystem.FileSystem;
        const seen: string[] = [];
        place.agents.answer = ({ folder }) =>
          Effect.gen(function* () {
            seen.push(yield* fs.readFileString(`${folder}/login.ts`));
            yield* fs.writeFileString(`${folder}/login.ts`, "changed");
            return says(seen.length === 1 ? wrong : good);
          });
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const { workId } = yield* ask(server);
            yield* watchUntil(server, workId, isDrawn);
          }),
        );
        expect(seen).toEqual(["old", "old"]);
        const folder = place.agents.asked[0]!.folder;
        expect(yield* fs.readFileString(`${folder}/login.ts`)).toBe("old");
      }),
    ),
  );

  it.live("is the only one of its work, and goes when the work is put away", () =>
    scoped(
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const fs = yield* FileSystem.FileSystem;
        place.agents.answer = () => Effect.succeed(says(good));
        const nextRemoved = yield* watchRemoved(place);
        const areThere = () =>
          Effect.forEach(place.agents.asked, ({ folder }) => fs.exists(folder));
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const { workId } = yield* ask(server);
            yield* watchUntil(server, workId, isDrawn);
            expect(yield* areThere()).toEqual([true]);
            yield* askAgain(server, workId);
            expect(yield* areThere()).toEqual([false, true]);
            yield* nextRemoved;
            yield* server.archiveWork({ workId, archived: true });
            expect(yield* nextRemoved).toBe(place.agents.asked[1]?.folder);
            expect(yield* areThere()).toEqual([false, false]);
            yield* server.archiveWork({ workId, archived: false });
            yield* askAgain(server, workId);
            expect(yield* areThere()).toEqual([false, false, true]);
          }),
        );
      }),
    ),
  );

  it.live("stays when it belongs to a drawing that came after the archive", () =>
    scoped(
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const fs = yield* FileSystem.FileSystem;
        const nextRemoved = yield* watchRemoved(place);
        const { stopStep } = place.steps;
        const mayStop = yield* Deferred.make<void>();
        Object.assign(place.steps, {
          stopStep: (step: Parameters<typeof stopStep>[0]) =>
            Effect.andThen(Deferred.await(mayStop), stopStep(step)),
        });
        place.agents.answer = () => Effect.never;
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const { workId } = yield* ask(server);
            yield* untilAtWork(server);
            yield* server.archiveWork({ workId, archived: true });
            yield* server.archiveWork({ workId, archived: false });
            place.agents.answer = () => Effect.succeed(says(good));
            yield* askAgain(server, workId);
            const [first, second] = place.agents.asked;
            expect(yield* nextRemoved).toBe(first?.folder);
            yield* Deferred.succeed(mayStop, undefined);
            expect(yield* nextRemoved).toBe(first?.folder);
            expect(yield* fs.exists(second?.folder ?? "")).toBe(true);
          }),
        );
      }),
    ),
  );

  it.live("stops nobody when it cannot be removed, and is tried again later", () =>
    scoped(
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const nextTried = yield* watchRemoved(place, () =>
          Effect.fail(new RunnerError({ why: "failed", message: "It is in use." })),
        );
        place.agents.answer = () => Effect.succeed(says(good));
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const { workId } = yield* ask(server);
            yield* watchUntil(server, workId, isDrawn);
            const { folder } = place.agents.asked[0]!;
            yield* server.archiveWork({ workId, archived: true });
            expect(yield* nextTried).toBe(folder);
            yield* server.archiveWork({ workId, archived: false });
            yield* askAgain(server, workId);
            expect(yield* nextTried).toBe(folder);
            const work = yield* watchUntil(server, workId, () => true);
            expect(work).toMatchObject({ state: "draft", problems: [] });
          }),
        );
      }),
    ),
  );

  it.live("goes when a template was described, also when the page went away", () =>
    scoped(
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const fs = yield* FileSystem.FileSystem;
        const input = { projectId, words: "Mend a login", agent: "claude" } as const;
        place.agents.answer = () => Effect.succeed(says(good));
        const nextRemoved = yield* watchRemoved(place);
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            yield* server.describeTemplate(input);
            yield* nextRemoved;
            const isAsked = yield* Deferred.make<void>();
            place.agents.answer = () =>
              Deferred.succeed(isAsked, undefined).pipe(Effect.andThen(Effect.never));
            const page = yield* Effect.forkChild(server.describeTemplate(input));
            yield* Deferred.await(isAsked);
            yield* Fiber.interrupt(page);
            yield* nextRemoved;
          }),
        );
        const folders = place.agents.asked.map(({ folder }) => folder);
        expect(folders).toHaveLength(2);
        expect(yield* Effect.forEach(folders, (folder) => fs.exists(folder))).toEqual([
          false,
          false,
        ]);
      }),
    ),
  );

  it.live("says why it cannot be made, with something that helps", () =>
    scoped(
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const message =
          "This project has another git repository inside it (vendor/birds). A workflow cannot run in such a project yet.";
        Object.assign(place.folders, {
          create: () => Effect.fail(new RunnerError({ why: "failed", message })),
        });
        const work = yield* drawnWith(place);
        expect(work.problems.map(({ text }) => text)).toEqual([
          `${message} If that is something in the project, change it there. Then let it draw again.`,
        ]);
      }),
    ),
  );
});
