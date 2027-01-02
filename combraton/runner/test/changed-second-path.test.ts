// The drawing of a second path changes, which began with steps that it took over from the first one.
import { describe, expect } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import { DrawingRuns } from "../src/index.ts";
import { agent, reader } from "./drawings.ts";
import { change, refusal } from "./plan-kit.ts";
import { live, makeRun, provided, types } from "./run-kit.ts";

describe("a second path whose drawing changes", () => {
  live("keeps what it took over and was told, also after a step of it was redone", () =>
    provided(
      Effect.gen(function* () {
        let works = 0;
        const atWork = Deferred.makeUnsafe<void>();
        const run = yield* makeRun([agent("a"), agent("b", ["a"])], {
          b: () =>
            ++works === 1
              ? Effect.andThen(Deferred.succeed(atWork, undefined), Effect.never)
              : Effect.succeed({ result: "Did b" }),
        });
        const input = {
          ...run.input,
          reused: [{ stepId: "a", result: "Taken from there", chatId: null, said: "" }],
          note: { stepIds: ["b"], text: "Smaller, please" },
        };
        const next = [agent("a"), agent("b", ["a"]), reader("c", ["b"])];
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(input);
          yield* Deferred.await(atWork);
          yield* run.until("stepStarted");
          const other = [{ ...agent("a"), brief: "other" }, agent("b", ["a"])];
          expect(yield* refusal(change(input, other))).toContain("“a” has begun");
          yield* change(input, next, { words: "Mind the owl" });
          yield* runs.stopStep({ runId: input.runId, stepId: "b" });
          yield* run.until("paused");
          yield* runs.continueRun({ runId: input.runId, redo: true, note: "" });
          yield* run.until("stepStarted", 2);
          // The step that was redone has begun, so it stays as it is.
          const without = change(input, [agent("a"), reader("c", ["a"])], { basedOn: 3 });
          expect(yield* refusal(without)).toContain("“b” has begun");
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(run.told.map(({ title }) => title)).toEqual(["b", "b", "c"]);
        for (const { brief } of run.told.slice(0, 2)) {
          expect(brief).toContain("Taken from there");
          expect(brief).toContain("Smaller, please");
        }
        for (const { brief } of run.told.slice(1)) expect(brief).toContain("Mind the owl");
        expect(types(run.events())).not.toContain("stepStarted a");
      }),
    ),
  );
});
