// A look at told files can wait for a disk for ever, and no other work of the server may wait with it.
import * as HostProcess from "@combraton-base/shared/HostProcess";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as TestClock from "effect/testing/TestClock";

import { lookAtTold } from "../src/told-files.ts";

const told = (count: number, folder: string) =>
  Array.from({ length: count }, (_, index) => ({
    path: `${folder}/${index}`,
    what: "",
    stepId: "build",
    number: 1,
    name: "Build",
    runBegan: "2026-12-24T10:00:00.000Z",
  }));

/** A disk that says how often it was asked, and answers when `answers` is over. */
const diskThat = (answers: Effect.Effect<void>) => {
  const asked: string[] = [];
  const file = { type: "File", size: 3n, mtime: Option.none() };
  const layer = Layer.mergeAll(
    Path.layer,
    Layer.succeed(HostProcess.HomeDirectory, "/home/ana"),
    FileSystem.layerNoop({
      lstat: (path) =>
        Effect.suspend(() => {
          asked.push(path);
          return Effect.as(answers, file as unknown as FileSystem.File.Info);
        }),
    }),
  );
  return { asked, layer };
};

describe("a look at told files", () => {
  it.effect("holds at most two threads of the whole server until the disk answers", () =>
    Effect.gen(function* () {
      const free = yield* Deferred.make<void>();
      // All tests here share the two threads.
      yield* Effect.addFinalizer(() => Deferred.succeed(free, undefined));
      const { asked, layer } = diskThat(Deferred.await(free));
      const both = yield* Effect.all(
        [lookAtTold(told(10, "/a"), null), lookAtTold(told(10, "/b"), null)],
        { concurrency: "unbounded" },
      ).pipe(Effect.provide(layer), Effect.forkChild);
      yield* TestClock.adjust("2 seconds");
      const files = (yield* Fiber.join(both)).flat();
      expect(files).toHaveLength(20);
      expect(new Set(files.map(({ state }) => state))).toEqual(new Set(["notLooked"]));
      expect(asked).toHaveLength(2);

      // Nobody waits any more, but the disk still holds both.
      const later = yield* lookAtTold(told(1, "/c"), null).pipe(
        Effect.provide(layer),
        Effect.forkChild,
      );
      yield* TestClock.adjust("2 seconds");
      expect(yield* Fiber.join(later)).toMatchObject([{ state: "notLooked" }]);
      expect(asked).toHaveLength(2);

      yield* Deferred.succeed(free, undefined);
      const [now] = yield* lookAtTold(told(1, "/d"), null).pipe(Effect.provide(layer));
      expect(now).toMatchObject({ state: "there", size: 3 });
    }),
  );

  it.effect("is for the first 50 of them, and the others are named without it", () =>
    Effect.gen(function* () {
      const { asked, layer } = diskThat(Effect.void);
      const files = yield* lookAtTold(told(60, "/a"), null).pipe(Effect.provide(layer));
      expect(asked).toHaveLength(50);
      expect(files.map(({ path }) => path)).toEqual(told(60, "/a").map(({ path }) => path));
      expect(files.map(({ state }) => state)).toEqual(
        Array.from({ length: 60 }, (_, index) => (index < 50 ? "there" : "notLooked")),
      );
    }),
  );
});
