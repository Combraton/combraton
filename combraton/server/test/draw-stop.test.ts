import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import { workflow } from "./examples.ts";
import { ask, good, isDrawn, rowOf, says } from "./drawing-agents.ts";
import {
  createWork,
  makeTestPlace,
  startWork,
  type TestPlace,
  untilAtWork,
  watchUntil,
} from "./testkit.ts";

const isAtWork = { drawnBy: { agent: "claude", isDrawing: true, startedAt: expect.any(String) } };

/** How the work of the first agent that was asked ended. */
const endOf = (place: TestPlace) =>
  place.steps.waitForStep({ key: place.agents.asked[0]!.key, chatId: "chat-1" });

describe("a drawing that a person stops", () => {
  it.live("is shown and can be stopped while a run goes on", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = () => Effect.never;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* startWork(server);
          expect(yield* watchUntil(server, workId, () => true)).toMatchObject({ drawnBy: null });
          yield* server.askForChange({ workId, words: "Shorter" });
          const during = yield* watchUntil(server, workId, (work) => !!work.drawnBy?.chatId);
          expect(during).toMatchObject({ ...isAtWork, state: "running", canRun: false });
          expect((yield* rowOf(server))?.now).toBe("The next step starts. Claude Code is drawing.");
          yield* server.stopDrawing({ workId });
          const after = yield* watchUntil(server, workId, () => true);
          expect(after).toMatchObject({
            state: "running",
            canRun: true,
            workflow,
            lastChange:
              "The drawing is as it was. You stopped Claude Code before the drawing was there. Let it draw again.",
            drawnBy: { ...during.drawnBy, isDrawing: false },
          });
          expect(yield* rowOf(server)).toMatchObject({
            now: "The next step starts.",
            chats: [{ stepId: null, state: "stopped", endedAt: expect.any(String) }],
          });
          expect((yield* endOf(place)).outcome).toBe("stopped");
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is known also when it was stopped in the moment of its start", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = () => Effect.never;
      const hasStarted = yield* Deferred.make<void>();
      const goesOn = yield* Deferred.make<void>();
      const { startStep } = place.steps;
      Object.assign(place.steps, {
        startStep: (step: Parameters<typeof startStep>[0]) =>
          startStep(step).pipe(
            Effect.tap(() => Deferred.succeed(hasStarted, undefined)),
            Effect.tap(() => Deferred.await(goesOn)),
          ),
      });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          yield* Deferred.await(hasStarted);
          const stop = yield* Effect.forkChild(server.stopDrawing({ workId }), {
            startImmediately: true,
          });
          yield* Deferred.succeed(goesOn, undefined);
          yield* Fiber.join(stop);
          expect((yield* endOf(place)).outcome).toBe("stopped");
        }),
      );
    }).pipe(Effect.scoped),
  );

  // Each looks at ten moments, because eighty drawings are too much for one test.
  it.live.each([0, 10, 20, 30, 40, 50, 60, 70])(
    "leaves no agent at work, whether the stop comes %i turns later or a little after that",
    (first) =>
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            place.agents.answer = () => Effect.never;
            // oxlint-disable-next-line combraton/no-polling-loop-in-tests -- It waits for nothing: each round stops the drawing at another moment of its start.
            for (let moment = first; moment < first + 10; moment += 1) {
              const { workId } = yield* createWork(server);
              const asking = yield* Effect.forkChild(
                server.askForChange({ workId, words: "Shorter" }),
              );
              for (let turn = 0; turn < moment; turn += 1) yield* Effect.yieldNow;
              yield* server.stopDrawing({ workId });
              yield* Fiber.join(asking);
              const { drawnBy } = yield* watchUntil(server, workId, () => true);
              // The stop can come before anybody draws. Then the drawing goes on, and can be stopped.
              if (drawnBy?.isDrawing) yield* server.stopDrawing({ workId });
            }
            // It takes longer than what is left of the others.
            const stopped = place.agents.asked.length;
            place.agents.answer = () => Effect.succeed(says(good));
            const last = yield* ask(server);
            yield* watchUntil(server, last.workId, isDrawn);
            expect(place.agents.asked.length).toBeLessThanOrEqual(stopped + 1);
            for (const { key } of place.agents.asked) {
              const end = place.steps.waitForStep({ key, chatId: "" });
              expect((yield* end.pipe(Effect.timeout("2 seconds"))).outcome).not.toBe("failed");
            }
          }),
        );
      }).pipe(Effect.scoped),
  );

  it.live("is refused for a work that is gone, and does nothing where nobody draws", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const gone = yield* Effect.flip(server.stopDrawing({ workId: "nothing" }));
          expect(gone.reason).toBe("notFound");
          const { workId } = yield* startWork(server);
          const before = yield* watchUntil(server, workId, () => true);
          expect(yield* server.stopDrawing({ workId })).toEqual({});
          expect(yield* watchUntil(server, workId, () => true)).toEqual(before);
        }),
      );
    }).pipe(Effect.scoped),
  );
});

// An app that is started again can meet the old one while that still ends.
describe("a drawing that is not wanted any more", () => {
  it.live("does not change why it broke off", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = () => Effect.never;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (old) {
          const { workId } = yield* ask(old);
          yield* untilAtWork(old);
          yield* place.whileOpen(() => endOf(place));
          const work = yield* watchUntil(old, workId, ({ state }) => state !== "drawing");
          expect(work.problems[0]?.text).toBe(
            "Combraton was started again while Claude Code was drawing. Let it draw again.",
          );
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("does not end the next one", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = () => Effect.never;
      const { stopStep } = place.steps;
      const mayStop = yield* Deferred.make<void>();
      Object.assign(place.steps, {
        stopStep: (step: Parameters<typeof stopStep>[0]) =>
          Deferred.await(mayStop).pipe(Effect.andThen(stopStep(step))),
      });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (old) {
          const { workId } = yield* ask(old);
          yield* untilAtWork(old);
          yield* place.whileOpen(
            Effect.fnUntraced(function* (server) {
              yield* server.askForChange({ workId, words: "" });
              yield* watchUntil(server, workId, ({ drawnBy }) => drawnBy?.chatId === "chat-2");
              yield* Deferred.succeed(mayStop, undefined);
              const work = yield* watchUntil(
                old,
                workId,
                ({ state, drawnBy }) => state !== "drawing" || drawnBy?.chatId === "chat-2",
              );
              expect(work).toMatchObject({ state: "drawing", ...isAtWork });
            }),
          );
        }),
      );
    }).pipe(Effect.scoped),
  );
});
