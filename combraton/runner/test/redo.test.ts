// What the person's files and words are worth when a step goes on or runs again.
import { describe, expect } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import { DrawingRuns, RunWork } from "../src/index.ts";
import type { FakeAgent } from "../src/testing/index.ts";
import { agent, check, did, reader, review } from "./drawings.ts";
import { live, makeMoves, makeRun, provided, put, types, writes } from "./run-kit.ts";

describe("a redo", () => {
  live("of a failed check runs it on the files as they are, with the person's own fix", () =>
    provided(
      Effect.gen(function* () {
        const steps = [agent("build"), check("test", ["build"], "test -f fixed.txt")];
        const run = yield* makeRun(steps, { build: writes("built.txt") });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* run.until("paused");
          yield* put(run.folder, "fixed.txt", "by hand");
          yield* runs.continueRun({ runId: "run-1", redo: true, note: "" });
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect([...(yield* run.files).keys()]).toContain("fixed.txt");
      }),
    ),
  );

  live("of a review or a reader leaves the files as they are, and the brief says so", () =>
    provided(
      Effect.gen(function* () {
        for (const step of [review("look"), reader("look")]) {
          let tries = 0;
          const look: FakeAgent = () =>
            Effect.succeed(++tries === 1 ? {} : { result: "Good", verdict: "approved" });
          const run = yield* makeRun([step], { look });
          yield* Effect.gen(function* () {
            const runs = yield* DrawingRuns;
            yield* runs.start(run.input);
            yield* run.until("paused");
            yield* put(run.folder, "fixed.txt", "by hand");
            yield* runs.continueRun({ runId: "run-1", redo: true, note: "" });
            yield* run.until("finished");
          }).pipe(Effect.provide(run.layer));
          expect([...(yield* run.files).keys()]).toEqual(["birds.txt", "fixed.txt"]);
          expect(run.told[1]?.brief).toContain("wants it done again, on the files as they are now");
          expect(run.told[1]?.brief).not.toContain("The files are back");
        }
      }),
    ),
  );
});

describe("a stop", () => {
  live("while the files are put back after a crash counts, and no second agent starts", () =>
    provided(
      Effect.gen(function* () {
        let starts = 0;
        const cleaning = Deferred.makeUnsafe<void>();
        const crashes: FakeAgent = () => {
          starts += 1;
          return Effect.die("crash");
        };
        const moves = yield* makeMoves(
          [agent("a")],
          { a: crashes },
          (runner) => runner,
          (folders) => ({
            ...folders,
            restore: (how) =>
              Effect.ensuring(folders.restore(how), Deferred.succeed(cleaning, undefined)),
          }),
        );
        yield* Effect.gen(function* () {
          const work = yield* RunWork;
          const move = yield* Effect.forkChild(work.move(moves.input));
          yield* Deferred.await(cleaning);
          yield* work.stop({ runId: "run-1", stepId: "a" });
          yield* Fiber.join(move);
          expect(starts).toBe(1);
          expect(types(moves.events())).toEqual(["stepStarted a", "stepEnded a"]);
          expect(moves.events().at(-1)).toMatchObject({
            end: { outcome: "stopped", why: "youStopped", reason: "You stopped this step." },
          });
          yield* work.move(moves.input);
          expect(moves.events().at(-1)).toMatchObject({ type: "paused", why: "youStopped" });
        }).pipe(Effect.provide(moves.layer));
      }),
    ),
  );
});

describe("going on", () => {
  live("in a chat that was deleted starts a new one", () =>
    provided(
      Effect.gen(function* () {
        const moves = yield* makeMoves([agent("a")]);
        const [started, ended] = did("a", 1, { outcome: "stopped", why: "youStopped" });
        moves.save(
          started!,
          ended!,
          { type: "paused", stepId: "a", why: "youStopped", text: "" },
          { type: "continued", stepId: "a", redo: false, note: "" },
        );
        yield* RunWork.pipe(
          Effect.flatMap((work) => work.move(moves.input)),
          Effect.provide(moves.layer),
        );
        const later = moves.events().slice(4);
        expect(later.map(({ type }) => type)).toEqual([
          "stepStarting",
          "stepStarting",
          "stepStarted",
          "stepEnded",
        ]);
        expect(later[0]).toMatchObject({ round: 2, chatId: "chat of a" });
        expect(later[1]).toMatchObject({ round: 2, chatId: null });
        expect(later[2]).not.toMatchObject({ chatId: "chat of a" });
      }),
    ),
  );
});
