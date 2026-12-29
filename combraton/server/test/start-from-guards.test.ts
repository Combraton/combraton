// What must never happen with a run from a step: agents that nobody sees, or half of a work merged.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import type { Handlers } from "../src/index.ts";
import { closedInBetween, end, wentOn, withoutLog } from "./closed-in-between.ts";
import { checked, reviewed, started, workflow } from "./examples.ts";
import {
  decided,
  finished,
  firstRun,
  givenUp,
  mergeIt,
  onServer,
  pushWithFiles,
  untilRunIs,
} from "./more-runs.ts";
import { finish, lastStart } from "./second-path.ts";
import { makeTestPlace, startWork, watchUntil } from "./testkit.ts";

const failed = [...reviewed, started("tests"), checked(1), givenUp];
const fromTests = (runId: string) => ({ runId, stepId: "tests", seen: 1, number: 2 });
/** Asking for the places and starting, each with what it was refused with. */
const refusals = (server: Handlers, runId: string) =>
  Effect.all([
    Effect.flip(server.startPlaces({ runId })),
    Effect.flip(server.startFromStep(fromTests(runId))),
  ]).pipe(Effect.map((refused) => refused.map(({ message }) => message)));
const passes = [started("tests"), checked(0), ...decided, finished];

describe("a new run from a step", () => {
  onServer(
    "is one run after two clicks at the same moment",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server, failed);
      const click = server.startFromStep(fromTests(runId));
      const [one, two] = yield* Effect.all([click, click], { concurrency: 2 });
      expect(one).toEqual(two);
      expect((yield* server.listRuns({ workId })).runs).toHaveLength(2);
      // Another button at the same moment is another wish, and only one run can go on.
      const other = yield* Effect.flip(server.runAgain({ workId, seen: 1, number: 2 }));
      expect(other.message).toBe("This work is running already.");
      const elsewhere = yield* Effect.flip(
        server.startFromStep({ ...fromTests(runId), stepId: "review" }),
      );
      expect(elsewhere.message).toBe("This work is running already.");
    }),
  );

  it.live("goes on after the app was closed right after the click", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const next = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* firstRun(place, server, failed);
          return { workId, old: runId, ...(yield* server.startFromStep(fromTests(runId))) };
        }),
      );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* pushWithFiles(place, next.runId, passes);
          yield* untilRunIs(server, next.workId, next.runId, "done");
          const { runs } = yield* watchUntil(server, next.workId, () => true);
          expect(runs[0]).toMatchObject({
            begunFrom: { runId: next.old, number: 1, stepId: "tests" },
            steps: [{ reused: true }, { reused: true }, { proved: true }, {}],
          });
          expect((yield* server.receipt(next)).files).toEqual(["login.ts"]);
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  onServer(
    "waits for the old one to be over, and for its agents",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* startWork(server);
      yield* pushWithFiles(place, runId, [...reviewed, started("tests")]);
      yield* untilRunIs(server, workId, runId, "running");
      const running = "This work is running already.";
      expect(yield* refusals(server, runId)).toEqual([running, running]);
      yield* pushWithFiles(place, runId, [checked(1), givenUp]);
      yield* untilRunIs(server, workId, runId, "ended");
      place.agents.chatsAtWork.add("chat-build");
      expect((yield* Effect.flip(server.startFromStep(fromTests(runId)))).message).toBe(
        "An agent is still at work in an older run of this work.",
      );
    }),
  );

  onServer(
    "shares its changes with the old one, so only one of them can be merged",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server, failed);
      const next = yield* server.startFromStep(fromTests(runId));
      yield* pushWithFiles(place, next.runId, passes);
      yield* untilRunIs(server, workId, next.runId, "done");
      yield* mergeIt(server, next.runId);
      const old = yield* Effect.flip(server.toMerge({ runId }));
      expect(old).toMatchObject({
        message: "Run 2 is in your folder already, so this one cannot go there too.",
        nextAction: expect.stringContaining("Press “Run it again”"),
      });
      const third = yield* Effect.flip(server.startFromStep({ ...fromTests(runId), number: 3 }));
      expect(third.message).toBe(
        "Run 2 is in your folder already, so another one could never go there.",
      );
      expect((yield* Effect.flip(server.startPlaces(next))).message).toBe(
        "This run is in your folder already, so another one could never go there.",
      );
      // A run from the first step starts with those changes, and shares nothing else.
      yield* server.runAgain({ workId, seen: 1, number: 3 });
    }),
  );

  onServer(
    "needs the folder of the old one",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server, failed);
      const fs = yield* FileSystem.FileSystem;
      yield* fs.remove((yield* lastStart(place, runId)).folder, { recursive: true });
      const gone = "The folder of this run is gone, so nothing can start from it.";
      expect(yield* refusals(server, runId)).toEqual([gone, gone]);
      expect((yield* server.listRuns({ workId })).runs).toHaveLength(1);
    }),
  );

  onServer(
    "is not made of archived work",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server, failed);
      yield* server.archiveWork({ workId, archived: true });
      const refused = yield* Effect.flip(server.startFromStep(fromTests(runId)));
      expect(refused.message).toBe("This work is in the archive.");
    }),
  );
});

describe("a run of an older version", () => {
  onServer(
    "without saved files cannot be started from, and says why",
    Effect.fnUntraced(function* (place, server) {
      const { runId } = yield* finish(place, server);
      const { places, recommended } = yield* server.startPlaces({ runId });
      expect(places[2]).toEqual({
        stepId: "tests",
        canStart: false,
        why: "The files from right before this step were not saved, so nobody can start from there.",
        nextAction: "Choose an earlier step, or press “Run it again”.",
      });
      expect(recommended).toBeNull();
      expect((yield* Effect.flip(server.startFromStep(fromTests(runId)))).message).toBe(
        "The files from right before this step were not saved, so nobody can start from there.",
      );
    }),
  );

  onServer(
    "never lends a step the files of a later one",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* startWork(server);
      const { folder } = yield* lastStart(place, runId);
      const filesBefore = yield* place.folders.save(folder);
      yield* pushWithFiles(place, runId, reviewed);
      yield* place.runner.push(runId, started("tests"));
      yield* pushWithFiles(place, runId, [checked(1)]);
      const again = { stepId: "tests", round: 2, chatId: null, brief: null };
      yield* place.runner.push(runId, { type: "stepStarted", ...again, filesBefore });
      yield* pushWithFiles(place, runId, [checked(1, "", 2), givenUp]);
      yield* untilRunIs(server, workId, runId, "ended");
      const { places } = yield* server.startPlaces({ runId });
      expect(places.map(({ canStart }) => canStart)).toEqual([false, true, false, false]);
    }),
  );
});

describe("a run whose log was not read", () => {
  it.live("is read first, and refused as long as that cannot be", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { workId, runId } = yield* closedInBetween(place, true);
      const putBack = withoutLog(place, runId);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* watchUntil(server, workId, ({ state }) => state === "paused");
          const unread = yield* Effect.flip(server.startFromStep(fromTests(runId)));
          expect(unread._tag).toBe("CallError");
          yield* server.endRun({ runId });
          expect((yield* Effect.flip(server.startPlaces({ runId }))).message).toBe(
            "The log of this path cannot be read, so nobody knows how far it came.",
          );
          putBack();
          expect((yield* server.startPlaces({ runId })).places).toHaveLength(workflow.steps.length);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("and that went on after its end meanwhile is not left with its agents", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { workId, runId } = yield* closedInBetween(place, true);
      yield* place.runner.push(runId, wentOn);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const start = (seen: number) =>
            Effect.flip(server.startFromStep({ ...fromTests(runId), seen }));
          // The page still shows the drawing from before the run went on, and then the new one.
          expect((yield* start(1)).message).toContain("This drawing has changed");
          yield* watchUntil(server, workId, ({ version }) => version === 2);
          expect((yield* start(2)).message).toContain("This work is running already");
          yield* place.runner.push(runId, end);
          yield* watchUntil(server, workId, ({ state }) => state === "done");
          expect((yield* server.listRuns({ workId })).runs).toHaveLength(1);
        }),
      );
    }).pipe(Effect.scoped),
  );
});
