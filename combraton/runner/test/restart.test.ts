// Moves that are made again, because the app stopped just before their event was saved.
import type * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import type { PlatformError } from "effect/PlatformError";

import { RunFolders, RunnerError, RunWork, StepRunner } from "../src/index.ts";
import type { FakeAgent } from "../src/testing/index.ts";
import { agent, check, question, reader } from "./drawings.ts";
import { live, makeMoves, provided, put, types } from "./run-kit.ts";

const step = { kind: "agent", title: "a", agent: "claude", brief: "b", projectId: "p" } as const;

/** Saves the files, then changes one, as an agent does that started just before the stop. */
const startAgent = Effect.fnUntraced(function* (
  folder: string,
  key: string,
  files: "reads" | "changes",
) {
  const runner = yield* StepRunner;
  const handle = yield* runner.startStep({ ...step, files, folder, key });
  yield* runner.waitForStep(handle);
  return handle;
});

describe("what an agent works with", () => {
  live("is saved with its start, and with a new start after a crash", () =>
    provided(
      Effect.gen(function* () {
        const chosen = { model: "claude-opus-5-6", effort: "high" };
        let starts = 0;
        const crashesOnce: FakeAgent = () =>
          ++starts === 1 ? Effect.die("crash") : Effect.succeed({ result: "Did it" });
        const moves = yield* makeMoves([{ ...agent("a"), ...chosen }], { a: crashesOnce });
        yield* Effect.flatMap(RunWork, ({ move }) => move(moves.input)).pipe(
          Effect.provide(moves.layer),
        );
        const saved = (type: string) => moves.events().filter((event) => event.type === type);
        expect(saved("stepStarted")).toMatchObject([{ worksWith: chosen }]);
        expect(saved("agentRestarted")).toMatchObject([{ worksWith: chosen }]);
      }),
    ),
  );
});

describe("a restart between the start of an agent and its event", () => {
  live("keeps the files from before the first look, so a reader's changes are undone", () =>
    provided(
      Effect.gen(function* () {
        const moves = yield* makeMoves([reader("a")], {
          a: ({ folder }) => put(folder, "junk.txt", "x").pipe(Effect.as({ result: "Read it" })),
        });
        yield* Effect.gen(function* () {
          const filesBefore = yield* (yield* RunFolders).save(moves.folder);
          const { chatId } = yield* startAgent(moves.folder, "run-1/a/1", "reads");
          const about = { stepId: "a", round: 1 };
          moves.save({ type: "stepStarting", ...about, again: false, filesBefore, chatId: null });
          yield* (yield* RunWork).move(moves.input);
          expect([...(yield* moves.files).keys()]).toEqual(["birds.txt"]);
          expect(types(moves.events())).toEqual([
            "stepStarted a",
            "changesUndone a",
            "stepEnded a",
          ]);
          const started = moves.events().find(({ type }) => type === "stepStarted");
          expect(started).toMatchObject({ round: 1, chatId, filesBefore });
          // Nothing new was started, so nothing new is announced.
          expect(moves.events().filter(({ type }) => type === "stepStarting")).toHaveLength(1);
        }).pipe(Effect.provide(moves.layer));
      }),
    ),
  );

  live("leaves the files of a second agent alone that is at work after a crash", () =>
    provided(
      Effect.gen(function* () {
        let starts = 0;
        const obey: FakeAgent = ({ folder }) =>
          ++starts === 1
            ? Effect.die("crash")
            : put(folder, "work.txt", "x").pipe(Effect.as({ result: "Wrote it" }));
        const moves = yield* makeMoves([agent("a")], { a: obey });
        yield* Effect.gen(function* () {
          const filesBefore = yield* (yield* RunFolders).save(moves.folder);
          const { chatId } = yield* startAgent(moves.folder, "run-1/a/1", "changes");
          yield* startAgent(moves.folder, "run-1/a/1/again", "changes");
          const about = { stepId: "a", round: 1 };
          moves.save(
            { type: "stepStarted", ...about, chatId, brief: "b", filesBefore },
            { type: "stepStarting", ...about, again: true, filesBefore, chatId: null },
          );
          yield* (yield* RunWork).move(moves.input);
          expect([...(yield* moves.files).keys()]).toEqual(["birds.txt", "work.txt"]);
          expect(types(moves.events())).toEqual([
            "stepStarted a",
            "agentRestarted a",
            "stepEnded a",
          ]);
          expect(starts).toBe(2);
        }).pipe(Effect.provide(moves.layer));
      }),
    ),
  );

  live("goes on in the copy of a chat that was made already", () =>
    provided(
      Effect.gen(function* () {
        const seen: string[] = [];
        const moves = yield* makeMoves([agent("a")], {}, (runner) => ({
          ...runner,
          startStep: (one) =>
            Effect.andThen(
              Effect.sync(() => seen.push(`start in ${one.chatId}`)),
              runner.startStep(one),
            ),
          branchFrom: (...how) =>
            Effect.andThen(
              Effect.sync(() => seen.push(`copy for ${how[2]}`)),
              runner.branchFrom(...how),
            ),
        }));
        yield* Effect.gen(function* () {
          const { chatId } = yield* startAgent(moves.folder, "run-0/a/1", "changes");
          const from = yield* (yield* StepRunner).savePoint({ chatId });
          const input = { ...moves.input, continueChats: [{ stepId: "a", from }] };
          yield* (yield* RunWork).move(input);
          const [starting] = moves.events();
          if (starting?.type !== "stepStarting") throw new Error("No agent was announced.");
          expect(starting).toMatchObject({ round: 1, again: false });
          const inCopy = `start in ${starting.chatId}`;
          expect(starting.chatId).not.toBe(chatId);
          expect(seen).toEqual(["start in undefined", "copy for run-1/a/1", inCopy]);

          moves.onlyFirst(1);
          yield* (yield* RunWork).move(input);
          expect(seen.slice(3)).toEqual([inCopy]);
          expect(types(moves.events())).toEqual(["stepStarted a", "stepEnded a"]);
        }).pipe(Effect.provide(moves.layer));
      }),
    ),
  );
});

describe("a command that was at work when the app stopped", () => {
  const inStep = { stepId: "a", round: 1 };
  const cutOff = "The app was stopped while this command ran. It may have done its work.";
  /** A run whose command had started, and in which only the start was saved. */
  const cutOffRun = (
    command: string,
    test: (
      run: Effect.Success<ReturnType<typeof makeMoves>>,
      move: ReturnType<RunWork["Service"]["move"]>,
    ) => Effect.Effect<void, RunnerError | PlatformError, NodeServices.NodeServices>,
    asked = false,
  ) =>
    provided(
      Effect.gen(function* () {
        const steps = asked
          ? [question("go"), check("a", ["go"], command)]
          : [check("a", [], command)];
        const run = yield* makeMoves(steps);
        yield* put(run.folder, "deploy.sh", "echo x >> ran.txt\n");
        yield* Effect.gen(function* () {
          const filesBefore = yield* (yield* RunFolders).save(run.folder);
          const answer = { kind: "choose", index: 0 } as const;
          if (asked) run.save({ type: "answered", requestId: "1", stepId: "go", answer });
          run.save({ type: "stepStarted", ...inStep, chatId: null, brief: null, filesBefore });
          yield* test(run, (yield* RunWork).move(run.input));
        }).pipe(Effect.provide(run.layer));
      }),
    );

  live("does not run again by itself when it cannot be taken back", () =>
    cutOffRun(
      "sh deploy.sh",
      Effect.fnUntraced(function* (run, move) {
        yield* move;
        expect(types(run.events())).toEqual(["stepStarted a", "checkEnded a", "paused a"]);
        expect(run.events().slice(1)).toMatchObject([
          { ...inStep, exitCode: null, output: cutOff },
          { stepId: "a", why: "restarted", text: cutOff },
        ]);
        expect(yield* move).toBe("wait");
        expect([...(yield* run.files).keys()]).not.toContain("ran.txt");

        // Only the person can start it once more.
        run.save({ type: "continued", stepId: "a", redo: true, note: "" });
        yield* move;
        expect((yield* run.files).get("ran.txt")).toBe("x\n");
        expect(run.events().at(-1)).toMatchObject({ type: "checkEnded", round: 2, exitCode: 0 });
      }),
    ),
  );

  live("does not run again by itself right after a question, whatever its name is", () =>
    cutOffRun(
      "sh ship.sh",
      Effect.fnUntraced(function* (run, move) {
        yield* move;
        expect(run.events().at(-1)).toMatchObject({ type: "paused", why: "restarted" });
      }),
      true,
    ),
  );

  it.live.each([
    ["to go on", false],
    ["a redo", true],
  ] as const)("asks also at %s after its end could not be saved", ([, redo]) =>
    cutOffRun(
      "sh deploy.sh",
      Effect.fnUntraced(function* (run, move) {
        run.save(
          { type: "paused", stepId: "a", why: "agentFailed", text: "The disk is full." },
          { type: "continued", stepId: "a", redo, note: "" },
        );
        yield* move;
        expect([...(yield* run.files).keys()]).not.toContain("ran.txt");
        expect(run.events().at(-1)).toMatchObject({ why: "restarted", text: cutOff });
      }),
    ),
  );

  live("runs again when it only checks, and the events say so", () =>
    cutOffRun(
      "echo x >> ran.txt",
      Effect.fnUntraced(function* (run, move) {
        yield* move;
        // The shell of Windows writes the end of the line in its own way.
        expect((yield* run.files).get("ran.txt")?.trim()).toBe("x");
        const [first, again, end] = run.events();
        expect(again).toEqual(first);
        expect(end).toMatchObject({ type: "checkEnded", ...inStep, exitCode: 0 });
      }),
    ),
  );
});

describe("trouble in a move", () => {
  live("of our own making pauses the run and says so, instead of ending without a word", () =>
    provided(
      Effect.gen(function* () {
        const moves = yield* makeMoves([agent("a")], {}, (runner) => ({
          ...runner,
          startStep: () => Effect.die("a mistake in our code"),
        }));
        const next = yield* RunWork.pipe(
          Effect.flatMap((work) => work.move(moves.input)),
          Effect.provide(moves.layer),
        );
        expect(next).toBe("again");
        expect(moves.events().at(-1)).toMatchObject({ type: "paused", why: "agentFailed" });
      }),
    ),
  );

  live("while waiting for an agent stops it, so that no second one works beside it", () =>
    provided(
      Effect.gen(function* () {
        const stopped: string[] = [];
        const moves = yield* makeMoves([agent("a")], { a: () => Effect.never }, (runner) => ({
          ...runner,
          waitForStep: () =>
            Effect.fail(new RunnerError({ why: "failed", message: "The chat could not be read." })),
          stopStep: (one) =>
            Effect.andThen(
              Effect.sync(() => stopped.push(one.key)),
              runner.stopStep(one),
            ),
        }));
        yield* RunWork.pipe(
          Effect.flatMap((work) => work.move(moves.input)),
          Effect.provide(moves.layer),
        );
        expect(stopped).toEqual(["run-1/a/1"]);
        expect(moves.events().at(-1)).toMatchObject({
          end: { outcome: "failed", reason: "The chat could not be read." },
        });
      }),
    ),
  );
});
