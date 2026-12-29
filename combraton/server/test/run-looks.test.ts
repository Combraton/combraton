// How often the server looks at the folder of a run, however many pages ask and however busy it is.
import { type Between, RunnerError } from "@combraton/runner";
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
  const asked: Between[] = [];
  const now = { sign: 0, atOnce: 0, most: 0, takes: 200, isBroken: false, times: 0 };
  const compare = Effect.fnUntraced(function* (between: Between) {
    asked.push(between);
    if (between.to !== "now") return { state: "saved", files: [] };
    began.push(yield* Clock.currentTimeMillis);
    now.atOnce += 1;
    now.most = Math.max(now.most, now.atOnce);
    yield* Effect.sleep(now.takes);
    now.atOnce -= 1;
    if (now.isBroken) return yield* new RunnerError({ why: "failed", message: "No disk." });
    return { state: `look ${began.length}`, files: [] };
  });
  const writtenAt = () =>
    Effect.sync(() => {
      now.times += 1;
      return new Map<string, Date>();
    });
  const looks = yield* makeRunLooks(compare, () => now.sign, writtenAt);
  const eventAt = (at: number) => [
    { number: 1, at: DateTime.formatIso(DateTime.makeUnsafe(at)), event: ended("build") },
  ];
  const ask = Effect.scoped(Effect.map(looks.look(run, []), ({ state }) => state));
  const askAfter = (at: number) =>
    Effect.scoped(Effect.map(looks.look(run, eventAt(at)), ({ state }) => state));
  return { looks, began, asked, now, ask, askAfter };
});

/** Pages ask ten times a second for so many seconds, each time after a new sign or a new event. */
const askAlways = Effect.fnUntraced(function* (
  { ask, askAfter, now }: Effect.Success<typeof makeLooks>,
  seconds: number,
) {
  const all = [yield* Effect.forkChild(ask)];
  for (let at = 100; at <= seconds * 1000; at += 100) {
    yield* TestClock.adjust(100);
    now.sign = at;
    all.push(yield* Effect.forkChild(at % 200 === 0 ? ask : askAfter(at)));
    yield* settled;
  }
  yield* TestClock.adjust("2 minutes");
  for (const page of all) yield* Fiber.join(page);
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

it.effect("a new sign needs a new look, three seconds after the end of the last one", () =>
  Effect.gen(function* () {
    const looks = yield* makeLooks;
    yield* askAlways(looks, 10);
    expect(looks.began).toEqual([0, 3200, 6400, 9600, 12_800]);
    expect(looks.now.most).toBe(1);
  }).pipe(Effect.scoped),
);

it.effect("after a look that took long, git rests for as long", () =>
  Effect.gen(function* () {
    const looks = yield* makeLooks;
    looks.now.takes = 10_000;
    yield* askAlways(looks, 45);
    expect(looks.began).toEqual([0, 20_000, 40_000, 60_000]);
  }).pipe(Effect.scoped),
);

it.effect("git rests after a look that failed too, and then it is tried again", () =>
  Effect.gen(function* () {
    const { began, now, ask } = yield* makeLooks;
    Object.assign(now, { takes: 10_000, isBroken: true });
    const first = yield* Effect.forkChild(Effect.flip(ask));
    yield* settled;
    yield* TestClock.adjust(10_000);
    expect((yield* Fiber.join(first)).message).toBe("No disk.");
    now.isBroken = false;
    const second = yield* Effect.forkChild(ask);
    yield* settled;
    yield* TestClock.adjust(20_000);
    expect(yield* Fiber.join(second)).toBe("look 2");
    expect(began).toEqual([0, 20_000]);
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

it.effect("the next look waits until nobody reads the files of the last one any more", () =>
  Effect.gen(function* () {
    const { looks, began, now, ask } = yield* makeLooks;
    const reads = yield* Effect.forkChild(
      Effect.scoped(Effect.andThen(looks.look(run, []), Effect.sleep(20_000))),
    );
    yield* settled;
    yield* TestClock.adjust(5000);
    now.sign = 5000;
    const next = yield* Effect.forkChild(ask);
    yield* settled;
    yield* TestClock.adjust(10_000);
    expect(began).toEqual([0]);
    yield* TestClock.adjust(6000);
    yield* Fiber.join(reads);
    expect(yield* Fiber.join(next)).toBe("look 2");
    expect(began).toEqual([0, 20_200]);
    // A page that goes away in the middle holds up nobody.
    const away = yield* Effect.forkChild(
      Effect.scoped(Effect.andThen(looks.look(run, []), Effect.never)),
    );
    yield* settled;
    yield* Fiber.interrupt(away);
    yield* TestClock.adjust(10_000);
    const last = yield* Effect.forkChild(ask);
    yield* settled;
    yield* TestClock.adjust(200);
    expect(yield* Fiber.join(last)).toBe("look 3");
  }).pipe(Effect.scoped),
);

it.effect("the disk is asked once for the times of a look, and only when somebody wants them", () =>
  Effect.gen(function* () {
    const { looks, now, ask } = yield* makeLooks;
    const first = yield* Effect.forkChild(ask);
    yield* settled;
    yield* TestClock.adjust(200);
    yield* Fiber.join(first);
    expect(now.times).toBe(0);
    const times = Effect.scoped(Effect.flatMap(looks.look(run, []), ({ times }) => times));
    yield* times;
    yield* times;
    expect(now.times).toBe(1);
  }).pipe(Effect.scoped),
);

it.effect("what is different between two saved points is asked once", () =>
  Effect.gen(function* () {
    const { looks, asked } = yield* makeLooks;
    const { folder } = run;
    const both = { folder, from: { folder, ref: "1" }, to: { folder, ref: "2" } };
    yield* looks.between(both);
    yield* looks.between(both);
    yield* looks.between({ ...both, to: { state: "a" } });
    yield* looks.between({ ...both, to: { state: "b" } });
    expect(asked).toHaveLength(3);
  }).pipe(Effect.scoped),
);
