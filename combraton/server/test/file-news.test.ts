// The sign that files of a run may have changed: a number that grows, at most every three seconds.
import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { makeFileNews } from "../src/file-news.ts";
import { runView } from "../src/view.ts";
import { checked, ended, numbered, reviewed, runRecord, started } from "./examples.ts";
import { makeTestPlace, pushAll, startWork, watchUntil } from "./testkit.ts";

type Events = Parameters<typeof numbered>[0];
const workWith = (events: Events, endedAt: string | null = null) =>
  ({
    workId: "work-1",
    runs: [runView(runRecord({ endedAt }), numbered(events))],
  }) as unknown as WorkView;

const settled = Effect.yieldNow.pipe(Effect.repeat({ times: 50 }));

const make = Effect.gen(function* () {
  let told = 0;
  const news = yield* makeFileNews(
    Effect.sync(() => {
      told += 1;
    }),
  );
  const after = Effect.fnUntraced(function* (milliseconds: number) {
    yield* TestClock.adjust(milliseconds);
    yield* settled;
    return told;
  });
  return { news, after };
});

describe("the sign that files may have changed", () => {
  it.effect(
    "comes at once, and then at most every three seconds while an agent does something",
    () =>
      Effect.gen(function* () {
        const { news, after } = yield* make;
        const work = workWith([started("build")]);
        expect(news.over(work)).toBe(work);
        yield* news.agentActs("run-1", true);
        expect(yield* after(0)).toBe(1);
        const first = news.over(work).runs[0]?.filesNews ?? 0;
        for (let at = 0; at < 20; at += 1) {
          yield* news.agentActs("run-1", true);
          yield* after(100);
        }
        expect(yield* after(0)).toBe(1);
        expect(yield* after(1000)).toBe(2);
        expect(news.over(work).runs[0]?.filesNews).toBeGreaterThan(first);
        // One long command of the agent can write files for minutes, and nothing new is heard of it.
        expect(yield* after(9000)).toBe(5);
      }).pipe(Effect.scoped),
  );

  it.effect("comes once more when the agent is through, and then no more", () =>
    Effect.gen(function* () {
      const { news, after } = yield* make;
      yield* news.agentActs("run-1", true);
      yield* after(0);
      yield* news.agentActs("run-1", false);
      expect(yield* after(2900)).toBe(1);
      expect(yield* after(100)).toBe(2);
      expect(yield* after(60_000)).toBe(2);
    }).pipe(Effect.scoped),
  );

  it.effect("comes for as long as a command works, and when a step begins or ends", () =>
    Effect.gen(function* () {
      const { news, after } = yield* make;
      yield* news.follow(workWith([started("build")]));
      expect(yield* after(0)).toBe(1);
      yield* news.follow(workWith([started("build")]));
      expect(yield* after(10_000)).toBe(1);
      yield* news.follow(workWith([started("build"), ended("build")]));
      expect(yield* after(10_000)).toBe(2);
      const atCheck = [...reviewed, started("tests")];
      yield* news.follow(workWith(atCheck));
      expect(yield* after(0)).toBe(3);
      expect(yield* after(6000)).toBe(5);
      yield* news.follow(workWith([...atCheck, checked(0), { type: "finished" }], "later"));
      expect(yield* after(3000)).toBe(6);
      expect(yield* after(60_000)).toBe(6);
      expect(news.lastOf("run-1")).toBeGreaterThan(0);
      expect(news.lastOf("run-2")).toBeNull();
    }).pipe(Effect.scoped),
  );
});

it.live("reaches the page of the work with what an agent does", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const words = yield* Queue.unbounded<string | null>();
    place.agents.doing = () => Stream.fromQueue(words);
    yield* place.whileOpen((server) =>
      Effect.gen(function* () {
        const { workId, runId } = yield* startWork(server);
        yield* pushAll(place, runId, [started("build")]);
        const newsOf = (work: WorkView) => work.runs[0]?.filesNews ?? 0;
        const first = newsOf(yield* watchUntil(server, workId, (work) => newsOf(work) > 0));
        yield* Queue.offer(words, "Editing login.ts");
        const later = yield* watchUntil(server, workId, (work) => newsOf(work) > first);
        expect(later.runs[0]?.steps[0]?.doing).toBe("Editing login.ts");
        // What is saved and what the other parts of the server read knows nothing of it.
        expect((yield* server.projectWork({ projectId: "project-1" })).works).toHaveLength(1);
      }),
    );
  }).pipe(Effect.scoped),
);
