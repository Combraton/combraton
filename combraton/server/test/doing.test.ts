// What an agent does now reaches the page of its work, at most once a second for each run.
import type { WorkView } from "@combraton/drawing/views";
import { RunnerError } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Logger from "effect/Logger";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { makeDoing } from "../src/doing.ts";
import { runView } from "../src/view.ts";
import { ended, numbered, permission, runRecord, started } from "./examples.ts";
import { makeTestPlace, pushAll, startWork, watchUntil } from "./testkit.ts";

type Events = Parameters<typeof numbered>[0];

const workWith = (events: Events, endedAt: string | null = null) =>
  ({
    workId: "work-1",
    runs: [runView(runRecord({ endedAt }), numbered(events))],
  }) as unknown as WorkView;

const settled = Effect.yieldNow.pipe(Effect.repeat({ times: 50 }));

/** The chats of agents that say what they do when a test says so. */
const make = Effect.gen(function* () {
  const chats = new Map<string, Queue.Queue<string | null>>();
  const opened: string[] = [];
  let told = 0;
  const doing = yield* makeDoing({
    doing: (chatId) =>
      Stream.unwrap(
        Effect.gen(function* () {
          opened.push(chatId);
          const words = yield* Queue.unbounded<string | null>();
          chats.set(chatId, words);
          return Stream.fromQueue(words);
        }),
      ),
    tell: Effect.sync(() => {
      told += 1;
    }),
  });
  const says = Effect.fnUntraced(function* (chatId: string, ...words: readonly (string | null)[]) {
    const chat = chats.get(chatId);
    if (chat) yield* Queue.offerAll(chat, words);
    yield* settled;
  });
  const seen = (work: WorkView, stepId = "build") =>
    doing.over(work).runs[0]?.steps.find((step) => step.stepId === stepId)?.doing;
  return { doing, says, seen, opened, told: () => told };
});

describe("what an agent does now", () => {
  it.effect("is told while its step works, and never of a step that is over", () =>
    Effect.gen(function* () {
      const { doing, says, seen, opened } = yield* make;
      const works = workWith([started("build")]);
      yield* doing.follow(works);
      yield* settled;
      expect(doing.over(works)).toBe(works);
      yield* says("chat-build", "Editing login.ts");
      expect(seen(works)).toBe("Editing login.ts");
      expect(seen(workWith([started("build"), permission]))).toBeUndefined();
      const over = workWith([started("build"), ended("build")]);
      yield* doing.follow(over);
      expect(doing.over(over)).toBe(over);
      // A new round in the same chat begins with nothing.
      const again = workWith([started("build"), ended("build"), started("build", 2)]);
      yield* doing.follow(again);
      yield* settled;
      expect(seen(again)).toBeUndefined();
      expect(opened).toEqual(["chat-build", "chat-build"]);
    }).pipe(Effect.scoped),
  );

  it.effect("is told at once, then at most once a second, and always the last", () =>
    Effect.gen(function* () {
      const { doing, says, seen, told } = yield* make;
      const works = workWith([started("build")]);
      yield* doing.follow(works);
      yield* settled;
      yield* says("chat-build", "Running echo 0");
      expect(told()).toBe(1);
      for (let at = 1; at < 50; at += 1) {
        yield* TestClock.adjust(20);
        yield* says("chat-build", `Running echo ${at}`);
      }
      expect(told()).toBe(1);
      expect(seen(works)).toBe("Running echo 0");
      yield* TestClock.adjust(1000);
      yield* settled;
      expect(told()).toBe(2);
      expect(seen(works)).toBe("Running echo 49");
    }).pipe(Effect.scoped),
  );

  it.effect("goes away with the words, and with the run", () =>
    Effect.gen(function* () {
      const { doing, says, seen } = yield* make;
      const works = workWith([started("build")]);
      yield* doing.follow(works);
      yield* settled;
      yield* says("chat-build", "Editing login.ts");
      yield* TestClock.adjust(1000);
      yield* says("chat-build", null);
      expect(seen(works)).toBeUndefined();
      yield* TestClock.adjust(1000);
      yield* says("chat-build", "Editing login.ts");
      yield* doing.follow(workWith([started("build")], "2026-12-24T11:00:00.000Z"));
      expect(seen(works)).toBeUndefined();
    }).pipe(Effect.scoped),
  );
});

it.effect("a chat that breaks off leaves no old words, and is listened to again", () =>
  Effect.gen(function* () {
    let tries = 0;
    const doing = yield* makeDoing({
      doing: () =>
        Stream.suspend(() => {
          tries += 1;
          const why = new RunnerError({ why: "failed", message: "Too slow." });
          return tries === 1
            ? Stream.concat(Stream.make("Editing a.ts"), Stream.fail(why))
            : Stream.concat(Stream.make("Editing b.ts"), Stream.never);
        }),
      tell: Effect.void,
    });
    const work = workWith([started("build")]);
    yield* doing.follow(work);
    yield* settled;
    yield* TestClock.adjust("2 seconds");
    yield* settled;
    expect(doingOf(doing.over(work))).toBeUndefined();
    yield* TestClock.adjust("5 seconds");
    yield* settled;
    expect(doingOf(doing.over(work))).toBe("Editing b.ts");
  }).pipe(Effect.scoped),
);

it.effect("a fault that nobody expected leaves no old words either", () =>
  Effect.gen(function* () {
    let tries = 0;
    const doing = yield* makeDoing({
      doing: () =>
        Stream.suspend(() => {
          tries += 1;
          return Stream.concat(Stream.make(`Editing ${tries}.ts`), Stream.die("A fault"));
        }),
      tell: Effect.void,
    });
    const work = workWith([started("build")]);
    yield* doing.follow(work);
    yield* settled;
    yield* TestClock.adjust("2 seconds");
    yield* settled;
    expect(doingOf(doing.over(work))).toBeUndefined();
    yield* TestClock.adjust("4 seconds");
    yield* settled;
    expect(tries).toBe(2);
  }).pipe(Effect.scoped),
);

it.effect("a chat that cannot be read is tried less and less often, and told of once", () => {
  const warnings: unknown[] = [];
  const logger = Logger.make(({ message }) => {
    warnings.push(message);
  });
  return Effect.gen(function* () {
    const tries: number[] = [];
    const doing = yield* makeDoing({
      doing: () =>
        Stream.unwrap(
          Effect.gen(function* () {
            tries.push((yield* Clock.currentTimeMillis) / 1000);
            return Stream.fail(new RunnerError({ why: "failed", message: "No such chat." }));
          }),
        ),
      tell: Effect.void,
    });
    yield* doing.follow(workWith([started("build")]));
    for (let at = 0; at < 300; at += 1) {
      yield* settled;
      yield* TestClock.adjust("1 second");
    }
    expect(tries).toEqual([0, 5, 15, 35, 75, 135, 195, 255]);
    // The next round of the step works in the same chat.
    yield* doing.follow(workWith([started("build"), ended("build"), started("build", 2)]));
    yield* settled;
    expect(tries).toHaveLength(9);
    expect(warnings).toHaveLength(1);
  }).pipe(Effect.scoped, Effect.provide(Logger.layer([logger])));
});

it.effect("a chat that gave words before it broke off is tried again soon", () =>
  Effect.gen(function* () {
    const tries: number[] = [];
    const doing = yield* makeDoing({
      doing: () =>
        Stream.unwrap(
          Effect.gen(function* () {
            tries.push((yield* Clock.currentTimeMillis) / 1000);
            const words = tries.length === 4 ? Stream.make("Editing 4.ts") : Stream.empty;
            const fault = new RunnerError({ why: "failed", message: "No such chat." });
            return Stream.concat(words, Stream.fail(fault));
          }),
        ),
      tell: Effect.void,
    });
    yield* doing.follow(workWith([started("build")]));
    for (let at = 0; at < 60; at += 1) {
      yield* settled;
      yield* TestClock.adjust("1 second");
    }
    expect(tries).toEqual([0, 5, 15, 35, 40, 50]);
  }).pipe(Effect.scoped),
);

const doingOf = (work: WorkView) =>
  work.runs[0]?.steps.find(({ stepId }) => stepId === "build")?.doing;

it.live("the page of a work sees it, and its row and what is saved do not", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    place.agents.doing = (chatId) =>
      Stream.concat(Stream.make(`Editing ${chatId}.ts`), Stream.never);
    yield* place.whileOpen((server) =>
      Effect.gen(function* () {
        const { workId, runId } = yield* startWork(server);
        yield* pushAll(place, runId, [started("build")]);
        const work = yield* watchUntil(server, workId, (now) => doingOf(now) !== undefined);
        expect(doingOf(work)).toBe("Editing chat-build.ts");
        expect(work.runs[0]?.now).toBe(
          "Codex is working on “Mend the login”. Next, Claude Code reviews it.",
        );
        yield* pushAll(place, runId, [ended("build")]);
        const over = yield* watchUntil(
          server,
          workId,
          (now) => now.runs[0]?.steps[0]?.state === "done",
        );
        expect(doingOf(over)).toBeUndefined();
      }),
    );
  }).pipe(Effect.scoped),
);
