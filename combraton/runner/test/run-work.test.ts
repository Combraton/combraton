// Single moves of a run that ended meanwhile, or whose folder refuses.
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { RunnerError, RunWork } from "../src/index.ts";
import { agent, check, did, reader } from "./drawings.ts";
import { live, makeMoves, provided, put, types } from "./run-kit.ts";

live("does not run a check when the run ended while its files were saved", () =>
  provided(
    Effect.gen(function* () {
      const moves = yield* makeMoves(
        [check("test", [], "touch ran.txt")],
        {},
        (runner) => runner,
        (folders, save) => ({
          ...folders,
          save: (folder) =>
            Effect.andThen(
              Effect.sync(() => save({ type: "ended" })),
              folders.save(folder),
            ),
        }),
      );
      const work = yield* RunWork.pipe(Effect.provide(moves.layer));
      yield* work.move(moves.input);
      expect([...(yield* moves.files).keys()]).toEqual(["birds.txt"]);
      expect(types(moves.events())).toEqual(["ended"]);
    }),
  ),
);

live("stops an agent that a restart of the app left at work in a run that is over", () =>
  provided(
    Effect.gen(function* () {
      const stopped: object[] = [];
      const moves = yield* makeMoves([agent("build")], {}, (runner) => ({
        ...runner,
        stopStep: (step) => Effect.sync(() => void stopped.push(step)),
      }));
      moves.save(did("build")[0]!, { type: "ended" });
      const work = yield* RunWork.pipe(Effect.provide(moves.layer));
      expect(yield* work.move(moves.input)).toBe("over");
      expect(stopped).toEqual([{ key: "run-1/build/1", chatId: "chat of build" }]);
    }),
  ),
);

describe("a folder that refuses, as with a git repository of its own inside it", () => {
  const message =
    "There is a git repository inside the folder of this run. Remove it, then continue.";
  const refusal = new RunnerError({ why: "failed", message });

  it.live.each([
    ["save", "an agent", agent("a")],
    ["save", "a check", check("a", [], "true")],
    ["restore", "a reader", reader("a")],
  ] as const)("in %s pauses the run at %s with its sentence, and goes on later", ([call, , step]) =>
    provided(
      Effect.gen(function* () {
        let refuses = true;
        const moves = yield* makeMoves(
          [step],
          { a: ({ folder }) => put(folder, "a.txt", "x").pipe(Effect.as({ result: "Did it" })) },
          (runner) => runner,
          (folders) => ({
            ...folders,
            save: (folder) =>
              refuses && call === "save" ? Effect.fail(refusal) : folders.save(folder),
            restore: (how) =>
              refuses && call === "restore" ? Effect.fail(refusal) : folders.restore(how),
          }),
        );
        yield* Effect.gen(function* () {
          const work = yield* RunWork;
          yield* work.move(moves.input);
          const paused = { type: "paused", stepId: "a", why: "agentFailed", text: message };
          expect(moves.events().at(-1)).toEqual(paused);
          expect(yield* work.move(moves.input)).toBe("wait");

          refuses = false;
          moves.save({ type: "continued", stepId: "a", redo: false, note: "" });
          yield* work.move(moves.input);
          yield* work.move(moves.input);
          expect(moves.events().at(-1)).toEqual({ type: "finished" });
        }).pipe(Effect.provide(moves.layer));
      }),
    ),
  );
});
