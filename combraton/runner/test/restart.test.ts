// Moves that are made again, because the app stopped just before their event was saved.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { RunFolders, RunnerError, RunWork, StepRunner } from "../src/index.ts";
import type { FakeAgent } from "../src/testing/index.ts";
import { agent, reader } from "./drawings.ts";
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
