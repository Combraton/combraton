import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { asks, ended, proved, started } from "./examples.ts";
import {
  createWork,
  makeTestPlace,
  nowHas,
  projectId,
  pushAll,
  runStateIs,
  startWork,
  watchUntil,
} from "./testkit.ts";

describe("after the app was started again", () => {
  const reopened = (events: readonly RunEvent[]) =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const before = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* startWork(server);
          yield* pushAll(place, runId, events);
          // The last event of each list ends this state, so all of them are taken in.
          yield* watchUntil(server, workId, ({ runs }) => runs[0]?.state !== "running");
          return { workId, runId };
        }),
      );
      return { place, ...before };
    });
  const stopped = { type: "paused", stepId: "build", why: "youStopped", text: "Stopped" } as const;

  it.live.each([
    { name: "an open question", events: [...proved, started("decide"), asks], state: "needsYou" },
    { name: "a paused run", events: [started("build"), stopped], state: "paused" },
  ])("shows $name as before, and goes on", ({ events, state }) =>
    Effect.gen(function* () {
      const { place, workId, runId } = yield* reopened(events);
      const shown = yield* place.whileOpen((server) => watchUntil(server, workId, () => true));
      expect(shown.runs[0]).toMatchObject({ runId, state });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          expect(yield* watchUntil(server, workId, () => true)).toEqual(shown);
          yield* place.runner.push(runId, { type: "finished" });
          yield* watchUntil(server, workId, runStateIs("done"));
        }),
      );
      // Each start of the app asks the runner to go on with the same run, and never with a new one.
      const orders = yield* place.runner.orders;
      expect(orders.length).toBeGreaterThan(1);
      expect(orders.every((one) => one.order === "start" && one.input.runId === runId)).toBe(true);
    }).pipe(Effect.scoped),
  );

  it.live("follows a step that was at work, also what happened while the app was closed", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { workId, runId } = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const work = yield* startWork(server);
          yield* place.runner.push(work.runId, started("build"));
          yield* watchUntil(server, work.workId, nowHas("Codex is working"));
          return work;
        }),
      );
      yield* place.runner.push(runId, ended("build", { result: "Mended it" }));
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const next = yield* watchUntil(server, workId, nowHas("The next step starts"));
          expect(next.runs[0]?.steps[0]).toMatchObject({
            state: "done",
            line: "Mended it",
            round: 1,
          });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("waits with a folder that could not be prepared, until the person says so", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const workId = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const broken = { prepareCommand: "false", copyFiles: [] };
          yield* server.saveProjectSetup({ projectId, setup: broken });
          const work = yield* createWork(server);
          yield* server.startRun(work);
          yield* watchUntil(server, work.workId, runStateIs("paused"));
          return work.workId;
        }),
      );
      const shown = yield* place.whileOpen((server) => watchUntil(server, workId, () => true));
      expect(shown.runs[0]?.pause?.why).toBe("prepareFailed");
      expect(yield* place.runner.orders).toEqual([]);
    }).pipe(Effect.scoped),
  );
});
