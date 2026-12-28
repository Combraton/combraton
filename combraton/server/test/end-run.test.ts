import { RunnerError } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import type { Handlers } from "../src/index.ts";
import {
  createWork,
  makeTestPlace,
  projectId,
  runStateIs,
  setup,
  startWork,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

describe("End", () => {
  const lost = new RunnerError({ why: "failed", message: "The runner did not start it." });
  /** A run that the runner refused, so the server had to pause it. */
  const startLost = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
    Object.assign(place.runs, { start: () => Effect.fail(lost) });
    yield* server.saveProjectSetup({ projectId, setup });
    const { workId } = yield* createWork(server);
    const { runId } = yield* server.startRun({ workId, seen: 1 });
    yield* watchUntil(server, workId, runStateIs("paused"));
    return { workId, runId };
  });

  it.live("goes to the runner also before anything has happened, and only the runner ends it", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* startWork(server);
          yield* server.endRun({ runId });
          expect((yield* place.runner.orders).at(-1)).toEqual({ order: "endRun", input: runId });
          expect((yield* watchUntil(server, workId, () => true)).state).toBe("running");
          yield* place.runner.push(runId, { type: "ended" });
          yield* watchUntil(server, workId, runStateIs("ended"));
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("does not count when the runner may still have the run", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* startLost(place, server);
          Object.assign(place.runs, { endRun: () => Effect.fail(lost) });
          expect((yield* Effect.flip(server.endRun({ runId }))).reason).toBe("failed");
          expect((yield* watchUntil(server, workId, () => true)).state).toBe("paused");

          const unknown = new RunnerError({ why: "notFound", message: "There is no such run." });
          Object.assign(place.runs, { endRun: () => Effect.fail(unknown) });
          yield* server.endRun({ runId });
          yield* watchUntil(server, workId, runStateIs("ended"));
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("does not wait for a folder that does not answer, and makes the receipt later", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* startLost(place, server);
          const { changes } = place.folders;
          const file = { path: "src/login.ts", how: "changed", patch: null } as const;
          const isAsked = yield* Deferred.make<void>();
          const answers = yield* Deferred.make<void>();
          let asked = 0;
          Object.assign(place.folders, {
            changes: (folder: string) =>
              Effect.suspend(() => {
                asked += 1;
                if (asked > 1) {
                  return Effect.map(changes(folder), (all) => ({ ...all, files: [file] }));
                }
                return Deferred.succeed(isAsked, undefined).pipe(
                  Effect.andThen(Deferred.await(answers)),
                  Effect.andThen(changes(folder)),
                );
              }),
          });
          yield* server.endRun({ runId });
          yield* server.archiveWork({ workId, archived: true });
          yield* server.archiveWork({ workId, archived: false });
          yield* Deferred.await(isAsked);
          // Who needs it now makes it, and the late one with less in it does not take its place.
          expect((yield* server.toMerge({ runId })).files).toEqual([file]);
          expect((yield* server.receipt({ runId })).files).toEqual([file.path]);
          yield* Deferred.succeed(answers, undefined);
          yield* Effect.replicateEffect(server.toMerge({ runId }), 10);
          expect((yield* server.receipt({ runId })).files).toEqual([file.path]);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("holds back only the same work when an agent is slow to stop", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { runId } = yield* startWork(server);
          const isAsked = yield* Deferred.make<void>();
          const hasStopped = yield* Deferred.make<void>();
          Object.assign(place.runs, {
            endRun: () =>
              Deferred.succeed(isAsked, undefined).pipe(Effect.andThen(Deferred.await(hasStopped))),
          });
          const end = yield* server.endRun({ runId }).pipe(Effect.forkChild);
          yield* Deferred.await(isAsked);
          yield* startWork(server);
          yield* Deferred.succeed(hasStopped, undefined);
          yield* Fiber.join(end);
        }),
      );
    }).pipe(Effect.scoped),
  );
});
