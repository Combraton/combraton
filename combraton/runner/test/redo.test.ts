// What the person's files and words are worth when a step goes on or runs again.
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import { readHistory } from "../src/history.ts";
import { DrawingRuns, type RunEvent, type RunFolders, RunnerError, RunWork } from "../src/index.ts";
import type { FakeAgent } from "../src/testing/index.ts";
import { agent, check, did, numbered, reader, review, runOf } from "./drawings.ts";
import { live, makeMoves, makeRun, provided, put, type Runner, types, writes } from "./run-kit.ts";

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

describe("a round whose agent could not start", () => {
  /** Signs the agent out for its second start. */
  const signedOutOnce = () => {
    let starts = 0;
    return (runner: Runner): Runner => ({
      ...runner,
      startStep: (step) =>
        ++starts === 2
          ? Effect.fail(
              new RunnerError({ why: "signedOut", message: "Claude Code is signed out." }),
            )
          : runner.startStep(step),
    });
  };

  live("keeps the work before it and the person's own files at a redo", () =>
    provided(
      Effect.gen(function* () {
        const steps = [agent("build"), check("test", ["build"], "test -f fixed.txt")];
        let tries = 0;
        const build: FakeAgent = ({ folder }) =>
          put(folder, ++tries === 1 ? "round 1.txt" : "fixed.txt", "x").pipe(
            Effect.as({ result: "Built it" }),
          );
        const run = yield* makeRun(steps, { build }, [], signedOutOnce());
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* run.until("paused");
          yield* put(run.folder, "by hand.txt", "x");
          yield* runs.continueRun({ runId: "run-1", redo: true, note: "Mend it" });
          expect(yield* run.until("paused", 2)).toMatchObject({ why: "signedOut" });
          yield* runs.continueRun({ runId: "run-1", redo: true, note: "" });
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        const names = ["birds.txt", "by hand.txt", "fixed.txt", "round 1.txt"];
        expect([...(yield* run.files).keys()].toSorted()).toEqual(names);
      }),
    ),
  );

  live("keeps what the person changed since a redo when they only go on", () =>
    provided(
      Effect.gen(function* () {
        let tries = 0;
        const build: FakeAgent = ({ folder }) =>
          ++tries === 1
            ? put(folder, "half.txt", "x").pipe(Effect.as({}))
            : Effect.succeed({ result: "Built it" });
        const run = yield* makeRun([agent("build")], { build }, [], signedOutOnce());
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* run.until("paused");
          yield* runs.continueRun({ runId: "run-1", redo: true, note: "" });
          yield* run.until("paused", 2);
          yield* put(run.folder, "by hand.txt", "x");
          yield* runs.continueRun({ runId: "run-1", redo: false, note: "" });
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect([...(yield* run.files).keys()].toSorted()).toEqual(["birds.txt", "by hand.txt"]);
      }),
    ),
  );

  it("still knows the files before a step that was stopped and went on", () => {
    const [started, ended] = did("a", 1, { outcome: "stopped", why: "youStopped" });
    const later = { folder: "/runs/run-1", ref: "later" };
    const about = { type: "stepStarting", stepId: "a", round: 2, chatId: null } as const;
    const goOn: readonly RunEvent[] = [
      started!,
      ended!,
      { type: "paused", stepId: "a", why: "youStopped", text: "" },
      { type: "continued", stepId: "a", redo: false, note: "" },
      { ...about, again: false, filesBefore: later },
    ];
    const known = readHistory(runOf([agent("a")]), numbered(goOn)).steps.get("a")!;
    expect(started).toMatchObject({ filesBefore: known.filesBefore });
  });
});

describe("the files that a redo goes back to", () => {
  /** Counts how often files are saved, and refuses it once. */
  const refusingOnce = (at: number) => {
    const count = { saves: 0 };
    const change = (folders: RunFolders["Service"]): RunFolders["Service"] => ({
      ...folders,
      save: (folder) =>
        ++count.saves === at
          ? Effect.fail(new RunnerError({ why: "failed", message: "Remove its .git folder." }))
          : folders.save(folder),
    });
    return { count, change };
  };

  live("are never those of the round before, when the work was sent back and could not start", () =>
    provided(
      Effect.gen(function* () {
        const steps = [agent("build"), check("test", ["build"], "test -f fixed.txt")];
        let tries = 0;
        const build: FakeAgent = ({ folder }) =>
          put(folder, ++tries === 1 ? "round 1.txt" : "fixed.txt", "x").pipe(
            Effect.as({ result: "Built it" }),
          );
        // The first two are before the first round and before the check.
        const { change } = refusingOnce(3);
        const back = [{ from: "test", backTo: "build", max: 2 }];
        const run = yield* makeRun(steps, { build }, back, (runner) => runner, change);
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          expect(yield* run.until("paused")).toMatchObject({ text: "Remove its .git folder." });
          yield* put(run.folder, "by hand.txt", "x");
          yield* runs.continueRun({ runId: "run-1", redo: true, note: "" });
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        const names = ["birds.txt", "by hand.txt", "fixed.txt", "round 1.txt"];
        expect([...(yield* run.files).keys()].toSorted()).toEqual(names);
      }),
    ),
  );

  live("are not saved once more after they were put back, because that could fail", () =>
    provided(
      Effect.gen(function* () {
        let tries = 0;
        const build: FakeAgent = ({ folder }) =>
          ++tries === 1
            ? put(folder, "half.txt", "x").pipe(Effect.as({}))
            : Effect.succeed({ result: "Built it" });
        const { count, change } = refusingOnce(2);
        const run = yield* makeRun([agent("build")], { build }, [], (runner) => runner, change);
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* run.until("paused");
          yield* runs.continueRun({ runId: "run-1", redo: true, note: "" });
          yield* run.until("finished").pipe(Effect.raceFirst(run.until("paused", 2)));
        }).pipe(Effect.provide(run.layer));
        expect(run.events().at(-1)).toEqual({ type: "finished" });
        expect(count.saves).toBe(1);
        expect([...(yield* run.files).keys()]).toEqual(["birds.txt"]);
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
          yield* work.stop({ runId: "run-1", stepId: "a", by: "person" });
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
