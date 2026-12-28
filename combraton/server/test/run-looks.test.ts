// How often the server looks at the folder of a run, however many pages ask and however busy it is.
import { expect, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";

import { makeRunLooks } from "../src/run-looks.ts";
import { ended } from "./examples.ts";

const run = { runId: "run-1", folder: "/runs/run-1" };
const settled = Effect.yieldNow.pipe(Effect.repeat({ times: 50 }));

/** Looks that take a while, and the last sign that files may have changed. */
const makeLooks = Effect.gen(function* () {
  const began: number[] = [];
  const now = { sign: 0, atOnce: 0, most: 0 };
  const compare = Effect.fnUntraced(function* () {
    began.push(yield* Clock.currentTimeMillis);
    now.atOnce += 1;
    now.most = Math.max(now.most, now.atOnce);
    yield* Effect.sleep(200);
    now.atOnce -= 1;
    return { state: `look ${began.length}`, files: [] };
  });
  const { look } = yield* makeRunLooks(compare, () => now.sign);
  const eventAt = (at: number) => [
    { number: 1, at: DateTime.formatIso(DateTime.makeUnsafe(at)), event: ended("build") },
  ];
  const ask = Effect.map(look(run, []), ({ state }) => state);
  const askAfter = (at: number) => Effect.map(look(run, eventAt(at)), ({ state }) => state);
  return { began, now, ask, askAfter };
});

it.effect("one look answers all pages that ask after the same sign", () =>
  Effect.gen(function* () {
    const { began, ask, now } = yield* makeLooks;
    const pages = yield* Effect.forkChild(
      Effect.all(
        Array.from({ length: 10 }, () => ask),
        { concurrency: "unbounded" },
      ),
    );
    yield* settled;
    yield* TestClock.adjust(200);
    expect(new Set(yield* Fiber.join(pages))).toEqual(new Set(["look 1"]));
    yield* TestClock.adjust(2000);
    expect(yield* ask).toBe("look 1");
    expect(began).toEqual([0]);
    expect(now.most).toBe(1);
  }).pipe(Effect.scoped),
);

it.effect("a new sign needs a new look, three seconds after the last one and not before", () =>
  Effect.gen(function* () {
    const { began, ask, askAfter, now } = yield* makeLooks;
    const all = [yield* Effect.forkChild(ask)];
    // Pages ask ten times a second for ten seconds, each time after a new sign or a new event.
    for (let at = 100; at <= 10_000; at += 100) {
      yield* TestClock.adjust(100);
      now.sign = at;
      all.push(yield* Effect.forkChild(at % 200 === 0 ? ask : askAfter(at)));
      yield* settled;
    }
    yield* TestClock.adjust(10_000);
    for (const page of all) yield* Fiber.join(page);
    expect(began).toEqual([0, 3000, 6000, 9000, 12_000]);
    expect(now.most).toBe(1);
  }).pipe(Effect.scoped),
);

it.effect(
  "a look that is older than three seconds does not count, and nobody waits for the next",
  () =>
    Effect.gen(function* () {
      const { began, ask } = yield* makeLooks;
      for (const at of [0, 60_000]) {
        const page = yield* Effect.forkChild(ask);
        yield* settled;
        yield* TestClock.adjust(200);
        yield* Fiber.join(page);
        expect(began.at(-1)).toBe(at);
        yield* TestClock.adjust(59_800);
      }
    }).pipe(Effect.scoped),
);
