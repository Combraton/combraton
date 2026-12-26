// How many files a step changed, as its card says it.
import type { WorkView } from "@combraton/drawing/views";
import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as NodeServices from "@effect/platform-node/NodeServices";

import { nothingSeen } from "../src/records.ts";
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

describe("the files of a step that asks", () => {
  const counted = { build: { event: 2, changedFiles: 3 } };
  const seen = { ...nothingSeen, changedWhenAsked: counted };
  const one = [started("build"), asksForCommand("request-1")];
  const both = [...one, asksForCommand("request-2")];
  it.each([
    [one, 3],
    [[...both, allowsForRun("request-1")], 3],
    [[...both, allowsForRun("request-2")], 3],
    [[...one, allowsForRun("request-1")], undefined],
    // It worked in between, so nobody knows until they are counted again.
    [[...one, allowsForRun("request-1"), asksForCommand("request-2")], undefined],
  ])("are known until no question of it is open any more: %#", (events, files) => {
    const { steps } = runView(runRecord({ seen }), numbered(events));
    expect(steps.find(({ stepId }) => stepId === "build")?.changedFiles).toBe(files);
  });
});

const requestsOf = (work: WorkView) => work.runs[0]?.requests.length;

/** A step at work whose folder a test can change, in an open app. */
const atWork = <A, E, R>(
  test: (step: {
    readonly happens: (...events: readonly RunEvent[]) => ReturnType<typeof pushAll>;
    readonly write: (file: string) => ReturnType<FileSystem.FileSystem["writeFileString"]>;
    readonly until: (is: (work: WorkView) => boolean) => ReturnType<typeof watchUntil>;
  }) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const files = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const place = yield* makeTestPlace;
    yield* place.whileOpen((server) =>
      Effect.gen(function* () {
        const { workId, runId } = yield* startWork(server);
        const [order] = (yield* place.runner.orders).filter((one) => one.order === "start");
        const folder = order?.order === "start" ? order.input.folder : "";
        const filesBefore = yield* place.folders.save(folder);
        yield* pushAll(place, runId, [{ ...started("build"), filesBefore } as RunEvent]);
        yield* test({
          happens: (...events) => pushAll(place, runId, events),
          write: (file) => files.writeFileString(path.join(folder, file), "new"),
          until: (is) => watchUntil(server, workId, is),
        });
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

describe("a step that waits for the person", () => {
  it.effect("says how many files it changed so far, and nothing once it works again", () =>
    atWork(({ happens, write, until }) =>
      Effect.gen(function* () {
        yield* write("login.ts");
        yield* happens(asksForCommand("request-1"));
        const asking = yield* until((work) => filesOf(work) !== undefined);
        expect(filesOf(asking)).toBe(1);
        expect(asking.runs[0]?.state).toBe("needsYou");
        yield* happens(allowsForRun("request-1"));
        const works = yield* until((work) => work.runs[0]?.state === "running");
        expect(filesOf(works)).toBeUndefined();
      }),
    ),
  );

  it.effect("says it for as long as any of its questions is open", () =>
    atWork(({ happens, write, until }) =>
      Effect.gen(function* () {
        yield* write("login.ts");
        yield* happens(asksForCommand("request-1"));
        yield* until((work) => filesOf(work) === 1);
        yield* write("login.test.ts");
        yield* happens(asksForCommand("request-2"));
        yield* until((work) => filesOf(work) === 2);
        yield* happens(allowsForRun("request-2"));
        const asking = yield* until((work) => requestsOf(work) === 1);
        expect(asking.runs[0]?.state).toBe("needsYou");
        expect(filesOf(asking)).toBe(2);
      }),
    ),
  );
});
