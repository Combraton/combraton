// A page that disconnects has its open calls interrupted. What it asked for must not stay half done.
import { expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

import type { Handlers } from "../src/index.ts";
import {
  createWork,
  makeTestPlace,
  nowHas,
  projectId,
  runStateIs,
  setup,
  watchUntil,
} from "./testkit.ts";

const idsOf = (server: Handlers) =>
  server.watchAllWork({}).pipe(
    Stream.runHead,
    Effect.map((first) =>
      first._tag === "Some" && first.value.type === "whole"
        ? first.value.rows.map(({ workId }) => workId).toSorted()
        : [],
    ),
  );

it.live("Run is done to its end", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* server.saveProjectSetup({ projectId, setup });
        const { workId } = yield* createWork(server);
        const isAtWork = yield* Deferred.make<void>();
        const goesOn = yield* Deferred.make<void>();
        Object.assign(place.folders, {
          inspect: () =>
            Deferred.succeed(isAtWork, undefined).pipe(
              Effect.andThen(Deferred.await(goesOn)),
              Effect.as("ready"),
            ),
        });
        const click = yield* server.startRun({ workId, seen: 1 }).pipe(Effect.forkChild);
        yield* Deferred.await(isAtWork);
        const leaves = yield* Fiber.interrupt(click).pipe(
          Effect.forkChild({ startImmediately: true }),
        );
        yield* Deferred.succeed(goesOn, undefined);
        yield* Fiber.join(leaves);
        yield* watchUntil(server, workId, nowHas("The next step starts"));
        expect((yield* place.runner.orders).map(({ order }) => order)).toEqual(["start"]);
      }),
    );
  }).pipe(Effect.scoped),
);

it.live("Continue is done to its end", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const broken = { prepareCommand: "false", copyFiles: [] };
        yield* server.saveProjectSetup({ projectId, setup: broken });
        const { workId } = yield* createWork(server);
        const { runId } = yield* server.startRun({ workId, seen: 1 });
        yield* watchUntil(server, workId, runStateIs("paused"));
        yield* server.saveProjectSetup({ projectId, setup });
        const click = yield* server
          .continueRun({ runId, redo: false, note: "" })
          .pipe(Effect.forkChild({ startImmediately: true }));
        yield* Fiber.interrupt(click);
        yield* watchUntil(server, workId, nowHas("The next step starts"));
      }),
    );
  }).pipe(Effect.scoped),
);

it.live("new work is there, and the list has it at once and after a restart", () =>
  Effect.gen(function* () {
    const { whileOpen } = yield* makeTestPlace;
    const shown = yield* whileOpen(
      Effect.fnUntraced(function* (server) {
        for (let made = 0; made < 10; made += 1) {
          const click = yield* createWork(server).pipe(
            Effect.forkChild({ startImmediately: true }),
          );
          yield* Fiber.interrupt(click);
        }
        return yield* idsOf(server);
      }),
    );
    expect(shown).toHaveLength(10);
    expect(yield* whileOpen(idsOf)).toEqual(shown);
  }).pipe(Effect.scoped),
);

it.live("Run once more carries on with an open run that nobody follows", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* server.saveProjectSetup({ projectId, setup });
        const { workId } = yield* createWork(server);
        const { events } = place.runs;
        const isLeft = yield* Deferred.make<void>();
        Object.assign(place.runs, {
          events: () => Stream.fromEffectDrain(Deferred.succeed(isLeft, undefined)),
        });
        const { runId } = yield* server.startRun({ workId, seen: 1 });
        yield* Deferred.await(isLeft);
        Object.assign(place.runs, { events });
        yield* place.runner.push(runId, { type: "finished" });
        expect(yield* server.startRun({ workId, seen: 1 })).toEqual({ runId });
        yield* watchUntil(server, workId, runStateIs("done"));
      }),
    );
  }).pipe(Effect.scoped),
);
