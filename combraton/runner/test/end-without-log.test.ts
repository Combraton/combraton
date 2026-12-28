// The person ends a run while its log cannot be read. What works in this process must stop all the same.
import { describe, expect } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import { DrawingRuns, type NumberedRunEvent, RunnerError } from "../src/index.ts";
import { reader } from "./drawings.ts";
import { live, makeRun, provided } from "./run-kit.ts";

const lost = new RunnerError({ why: "failed", message: "The log cannot be read." });

/** A run with two agents at work side by side, whose log is taken away then. */
const withoutLog = Effect.fnUntraced(function* (
  answer: Effect.Effect<readonly NumberedRunEvent[], RunnerError>,
  isOver = false,
) {
  const stopped: string[] = [];
  let isLost = false;
  let waiting = 0;
  const atWork = Deferred.makeUnsafe<void>();
  const run = yield* makeRun(
    [reader("a"), reader("b")],
    { a: () => Effect.never, b: () => Effect.never },
    [],
    (runner) => ({
      ...runner,
      waitForStep: (step) =>
        Effect.suspend(() => {
          waiting += 1;
          return waiting === 2 ? Deferred.succeed(atWork, undefined) : Effect.void;
        }).pipe(Effect.andThen(runner.waitForStep(step))),
      stopStep: (step) =>
        Effect.suspend(() => {
          stopped.push(step.key);
          return runner.stopStep(step);
        }),
    }),
    (folders) => folders,
    (log) => ({
      ...log,
      read: (runId) => (isLost ? answer : log.read(runId)),
      append: (runId, events) =>
        isLost && isOver ? Effect.succeed(false) : log.append(runId, events),
    }),
  );
  const take = Effect.andThen(
    Deferred.await(atWork),
    Effect.sync(() => {
      isLost = true;
    }),
  );
  return { run, take, stopped };
});

const both = ["run-1/a/1", "run-1/b/1"];

describe("the end of a run whose log cannot be read", () => {
  live("stops the agents at work, and still says that it could not end the run", () =>
    provided(
      Effect.gen(function* () {
        const { run, take, stopped } = yield* withoutLog(Effect.fail(lost));
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* take;
          expect(yield* Effect.flip(runs.endRun("run-1"))).toMatchObject({ why: "failed" });
          yield* Effect.repeat(Effect.yieldNow, { until: () => stopped.length >= 2 });
          expect(stopped.toSorted()).toEqual(both);
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  live("stops nothing when the run was over, because a change may have let it go on", () =>
    provided(
      Effect.gen(function* () {
        const { run, take, stopped } = yield* withoutLog(Effect.fail(lost), true);
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* take;
          expect(yield* Effect.flip(runs.endRun("run-1"))).toMatchObject({ why: "notNow" });
          yield* Effect.replicateEffect(Effect.yieldNow, 50);
          expect(stopped).toEqual([]);
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  live("stops them also when the log hangs and nobody waits any longer", () =>
    provided(
      Effect.gen(function* () {
        const { run, take, stopped } = yield* withoutLog(Effect.never);
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* take;
          const end = yield* Effect.forkChild(runs.endRun("run-1"));
          yield* Effect.yieldNow;
          yield* Fiber.interrupt(end);
          yield* Effect.repeat(Effect.yieldNow, { until: () => stopped.length >= 2 });
          expect(stopped.toSorted()).toEqual(both);
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );
});
