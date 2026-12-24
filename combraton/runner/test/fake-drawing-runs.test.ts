import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

import { DrawingRuns } from "../src/index.ts";
import { FakeDrawingRuns, layerFakeDrawingRuns } from "../src/testing/index.ts";

const started = (stepId: string) =>
  ({
    type: "stepStarted",
    stepId,
    round: 1,
    chatId: null,
    brief: null,
    filesBefore: null,
  }) as const;

it.effect("sends a run's events from the start, then live, and ends after the last one", () =>
  Effect.gen(function* () {
    const runs = yield* DrawingRuns;
    const fake = yield* FakeDrawingRuns;
    yield* fake.push("run-1", started("one"));
    yield* fake.push("run-2", started("of another run"));
    const seen = yield* runs.events("run-1").pipe(Stream.runCollect, Effect.forkChild);
    yield* fake.push("run-1", started("two"));
    yield* Effect.yieldNow;
    yield* fake.push("run-1", { type: "finished" });

    const events = yield* Fiber.join(seen);
    expect(events.map(({ number, event }) => [number, event])).toEqual([
      [1, started("one")],
      [2, started("two")],
      [3, { type: "finished" }],
    ]);
  }).pipe(Effect.provide(layerFakeDrawingRuns)),
);

it.effect("records every order", () =>
  Effect.gen(function* () {
    const runs = yield* DrawingRuns;
    const fake = yield* FakeDrawingRuns;
    yield* runs.stopStep({ runId: "run-1", stepId: "one" });
    yield* runs.endRun("run-1");
    expect(yield* fake.orders).toEqual([
      { order: "stopStep", input: { runId: "run-1", stepId: "one" } },
      { order: "endRun", input: "run-1" },
    ]);
  }).pipe(Effect.provide(layerFakeDrawingRuns)),
);
