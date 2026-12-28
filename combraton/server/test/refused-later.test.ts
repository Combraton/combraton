// A run that is there already, in a folder where no run may work any more.
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { started } from "./examples.ts";
import { finish, lastStart } from "./second-path.ts";
import {
  createWork,
  makeTestPlace,
  projectId,
  pushAll,
  runStateIs,
  setup,
  startWork,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

/** From now on no run can work in the project, and a copy of it is noted. */
const refuse = ({ folders }: TestPlace) => {
  const { create } = folders;
  const copies: string[] = [];
  Object.assign(folders, {
    inspect: () => Effect.succeed("notGit"),
    create: (input: Parameters<typeof create>[0]) => {
      copies.push(input.runId);
      return create(input);
    },
  });
  return copies;
};

const standsStill = {
  stepId: null,
  why: "prepareFailed",
  text: "~/code/my project is not a git repository, so a run cannot get a folder of its own. Run “git init” in it and commit your files, then try again.",
  output: null,
  actions: ["continue", "end"],
};

describe("a run in a folder where none may work any more", () => {
  it.live("stands still and copies nothing when its folder is to be made once more", () =>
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
          const { inspect } = place.folders;
          const copies = refuse(place);
          yield* server.continueRun({ runId, redo: false, note: "" });
          const paused = yield* watchUntil(
            server,
            workId,
            ({ runs }) => runs[0]?.pause?.output === null,
          );
          expect(paused.runs[0]?.pause).toMatchObject(standsStill);
          expect(copies).toEqual([]);
          // After the person did what it says, the same run goes on.
          Object.assign(place.folders, { inspect });
          yield* server.continueRun({ runId, redo: false, note: "" });
          yield* lastStart(place, runId);
          expect(copies).toEqual([runId]);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("stands still and copies nothing when it is a second path", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* finish(place, server);
          const copies = refuse(place);
          yield* server.branchFrom({
            runId,
            stepId: "build",
            kind: "redo",
            note: "Once more",
            by: null,
          });
          const { runs } = yield* watchUntil(server, workId, (work) => work.runs[1]?.pause != null);
          expect(runs[1]?.pause).toMatchObject(standsStill);
          expect(copies).toEqual([]);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("stands still and copies nothing when the app starts", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { create } = place.folders;
      Object.assign(place.folders, { create: () => Effect.never });
      const { workId } = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup });
          const work = yield* createWork(server);
          yield* server.startRun({ workId: work.workId, seen: 1 });
          return work;
        }),
      );
      Object.assign(place.folders, { create });
      const copies = refuse(place);
      const { runs } = yield* place.whileOpen((server) =>
        watchUntil(server, workId, (work) => work.runs[0]?.pause != null),
      );
      expect(runs[0]?.pause).toMatchObject(standsStill);
      expect(copies).toEqual([]);
    }).pipe(Effect.scoped),
  );

  it.live("goes on when it has its folder already", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* startWork(server);
          yield* pushAll(place, runId, [
            started("build"),
            { type: "paused", stepId: "build", why: "youStopped", text: "Stopped" },
          ]);
          yield* watchUntil(server, workId, runStateIs("paused"));
          refuse(place);
          yield* server.continueRun({ runId, redo: false, note: "" });
          const orders = yield* place.runner.orders;
          expect(orders.at(-1)).toMatchObject({ order: "continueRun" });
          const { runs } = yield* watchUntil(server, workId, () => true);
          expect(runs[0]?.pause?.why).not.toBe("prepareFailed");
        }),
      );
    }).pipe(Effect.scoped),
  );
});
