// The sign that files may have changed stops when nobody works, also when the last words of an agent
// were still to be read when its step ended. A run can wait for its person all night.
import type { WorkView } from "@combraton/drawing/views";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { makeDoing } from "../src/doing.ts";
import { makeFileNews } from "../src/file-news.ts";
import { runView } from "../src/view.ts";
import { asks, ended, numbered, permission, runRecord, started } from "./examples.ts";

type Events = Parameters<typeof numbered>[0];

const workWith = (events: Events) =>
  ({
    workId: "work-1",
    runs: [runView(runRecord({}), numbered(events))],
  }) as unknown as WorkView;

const settled = Effect.yieldNow.pipe(Effect.repeat({ times: 50 }));

/** The words of one agent and the signs, put together as `live.ts` does it. */
const make = Effect.gen(function* () {
  let told = 0;
  const words = yield* Queue.unbounded<string | null>();
  const tell = Effect.sync(() => {
    told += 1;
  });
  const news = yield* makeFileNews(tell);
  const doing = yield* makeDoing({
    doing: () => Stream.fromQueue(words),
    tell: Effect.void,
    acts: news.agentActs,
  });
  return {
    says: (now: string | null) => Effect.andThen(Queue.offer(words, now), settled),
    now: Effect.fnUntraced(function* (events: Events) {
      const work = workWith(events);
      yield* doing.follow(work);
      yield* news.follow(work);
      yield* settled;
    }),
    /** How many signs came in this minute, a second at a time. */
    signsInAMinute: Effect.gen(function* () {
      const before = told;
      for (let second = 0; second < 60; second += 1) {
        yield* TestClock.adjust("1 second");
        yield* settled;
      }
      return told - before;
    }),
  };
});

it.effect("no sign comes while the run waits for the answer of the person", () =>
  Effect.gen(function* () {
    const { says, now, signsInAMinute } = yield* make;
    yield* now([started("build")]);
    yield* says("Editing login.ts");
    expect(yield* signsInAMinute).toBeGreaterThan(15);
    // The step ends while its last words still stand.
    yield* now([started("build"), ended("build")]);
    expect(yield* signsInAMinute).toBeLessThan(3);
    yield* now([started("build"), ended("build"), started("decide"), asks]);
    expect(yield* signsInAMinute).toBeLessThan(3);
    expect(yield* signsInAMinute).toBe(0);
  }).pipe(Effect.scoped),
);

it.effect(
  "no sign comes while an action waits for a permission, and they come again after it",
  () =>
    Effect.gen(function* () {
      const { says, now, signsInAMinute } = yield* make;
      yield* now([started("build")]);
      yield* says("Running npm test");
      const waits = [started("build"), permission];
      yield* now(waits);
      // The chat still calls this action one that goes on.
      yield* says("Running npm test again");
      expect(yield* signsInAMinute).toBeLessThan(3);
      expect(yield* signsInAMinute).toBe(0);
      yield* now([...waits, { type: "permissionAnswered", requestId: "request-1", allowed: true }]);
      expect(yield* signsInAMinute).toBeGreaterThan(15);
    }).pipe(Effect.scoped),
);
