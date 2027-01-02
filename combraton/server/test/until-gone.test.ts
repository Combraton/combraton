// Windows says "not permitted" of a folder that is being deleted. Here a made up file system says it.
import { describe, expect, it } from "@effect/vitest";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as PlatformError from "effect/PlatformError";
import * as TestClock from "effect/testing/TestClock";

import { untilGone } from "./until-gone.ts";

const folder = "/copies/one";
const fails = (tag: PlatformError.SystemErrorTag) =>
  Effect.fail(
    PlatformError.systemError({
      _tag: tag,
      module: "FileSystem",
      method: "access",
      pathOrDescriptor: folder,
    }),
  );

/** Asks a file system that gives these answers one after the other, and then the last one again. */
const waits = (answers: ReadonlyArray<Effect.Effect<boolean, PlatformError.PlatformError>>) => {
  let asked = 0;
  const exists = () =>
    Effect.suspend(() => answers[Math.min(asked++, answers.length - 1)] ?? Effect.succeed(false));
  const wait = Effect.gen(function* () {
    const waiting = yield* Effect.forkChild(untilGone(folder));
    yield* TestClock.adjust("11 seconds");
    return yield* Fiber.await(waiting);
  }).pipe(Effect.provide(FileSystem.layerNoop({ exists })));
  return { wait, asked: () => asked };
};

describe("waiting until a folder is gone", () => {
  it.effect("goes on while it is there, and while nobody may look at it", () =>
    Effect.gen(function* () {
      const { wait, asked } = waits([
        Effect.succeed(true),
        fails("PermissionDenied"),
        fails("PermissionDenied"),
        Effect.succeed(false),
      ]);
      expect(Exit.isSuccess(yield* wait)).toBe(true);
      expect(asked()).toBe(4);
    }),
  );

  it.effect("says so when it never goes, and tells of any other fault at once", () =>
    Effect.gen(function* () {
      const never = yield* waits([fails("PermissionDenied")]).wait;
      expect(Exit.isFailure(never) && Cause.pretty(never.cause)).toContain(
        `Still there after 10 seconds: ${folder}`,
      );
      const other = waits([fails("Busy")]);
      expect(Exit.isFailure(yield* other.wait)).toBe(true);
      expect(other.asked()).toBe(1);
    }),
  );
});
