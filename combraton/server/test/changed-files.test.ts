// How many files a step changed, as its card says it.
import type { WorkView } from "@combraton/drawing/views";
import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as NodeServices from "@effect/platform-node/NodeServices";

import { runView } from "../src/view.ts";
import {
  allowsForRun,
  asksForCommand,
  ended,
  numbered,
  reviewed,
  runRecord,
  sentBack,
  started,
} from "./examples.ts";
import { makeTestPlace, pushAll, startWork, watchUntil } from "./testkit.ts";

const stepIn = (events: readonly RunEvent[], stepId = "build") =>
  runView(runRecord(), numbered(events)).steps.find((one) => one.stepId === stepId);

const two = ended("build", { changedFiles: ["login.ts", "login.test.ts"] });

describe("how many files a step changed", () => {
  it("is known when it ends, however it ended", () => {
    expect(stepIn([started("build"), two])?.changedFiles).toBe(2);
    const failed = ended("build", { outcome: "failed", changedFiles: ["login.ts"] });
    expect(stepIn([started("build"), failed])?.changedFiles).toBe(1);
  });

  it("is left out when nothing changed, and for a step that may only read", () => {
    expect(stepIn([started("build"), ended("build")])).not.toHaveProperty("changedFiles");
    const reads = ended("review", { verdict: "approved", changedFiles: ["login.ts"] });
    expect(
      stepIn([...reviewed.slice(0, 2), started("review"), reads], "review"),
    ).not.toHaveProperty("changedFiles");
  });

  it("is that of the last round, and none while it works or waits to work again", () => {
    const back = [started("build"), two, started("review"), sentBack("review", 2)];
    expect(stepIn(back)).not.toHaveProperty("changedFiles");
    expect(stepIn([...back, started("build", 2)])).not.toHaveProperty("changedFiles");
    const again = ended("build", { changedFiles: ["login.ts"] }, 2);
    expect(stepIn([...back, started("build", 2), again])?.changedFiles).toBe(1);
  });
});

const filesOf = (work: WorkView) =>
  work.runs[0]?.steps.find(({ stepId }) => stepId === "build")?.changedFiles;

describe("a step that waits for the person", () => {
  it.effect("says how many files it changed so far, and nothing once it works again", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen((server) =>
        Effect.gen(function* () {
          const { workId, runId } = yield* startWork(server);
          const [order] = (yield* place.runner.orders).filter((one) => one.order === "start");
          const folder = order?.order === "start" ? order.input.folder : "";
          const filesBefore = yield* place.folders.save(folder);
          yield* pushAll(place, runId, [{ ...started("build"), filesBefore } as RunEvent]);
          const file = (yield* Path.Path).join(folder, "login.ts");
          yield* (yield* FileSystem.FileSystem).writeFileString(file, "new");
          yield* pushAll(place, runId, [asksForCommand("request-1")]);
          const asking = yield* watchUntil(server, workId, (work) => filesOf(work) !== undefined);
          expect(filesOf(asking)).toBe(1);
          expect(asking.runs[0]?.state).toBe("needsYou");
          yield* pushAll(place, runId, [allowsForRun("request-1")]);
          const works = yield* watchUntil(
            server,
            workId,
            (work) => work.runs[0]?.state === "running",
          );
          expect(filesOf(works)).toBeUndefined();
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
