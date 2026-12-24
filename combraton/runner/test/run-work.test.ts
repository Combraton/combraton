// Single moves of a run that ended meanwhile.
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { RunWork } from "../src/index.ts";
import { agent, check, did } from "./drawings.ts";
import { live, makeMoves, provided, types } from "./run-kit.ts";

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
