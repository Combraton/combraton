// The person changes the drawing while the agents of the run work.
import { describe, expect } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import { DrawingRuns } from "../src/index.ts";
import type { FakeAgent } from "../src/testing/index.ts";
import { agent, check, reader, review } from "./drawings.ts";
import { change, refusal } from "./plan-kit.ts";
import { live, makeRun, provided, types } from "./run-kit.ts";

type Run = Effect.Success<ReturnType<typeof makeRun>>;

/** An agent that ends when the test says so. */
const waits =
  (go: Deferred.Deferred<void>): FakeAgent =>
  ({ title }) =>
    Effect.as(Deferred.await(go), { result: `Did ${title}` });

const titles = (run: Run) => run.told.map(({ title }) => title);

describe("a drawing that changes while an agent works", () => {
  live("holds from the next step on, and leaves all that happened as it was", () =>
    provided(
      Effect.gen(function* () {
        const go = Deferred.makeUnsafe<void>();
        const first = [agent("a"), agent("b", ["a"]), check("t", ["b"], "true")];
        const run = yield* makeRun(first, { a: waits(go) });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* run.until("stepStarted");
          const before = run.events();
          const other = { ...agent("b", ["a"]), brief: "do b in another way" };
          const steps = [agent("a"), other, agent("c", ["b"]), check("t", ["c"], "true")];
          yield* change(run.input, steps, { words: "Mind the owl", proposedBy: "claude" });
          expect(run.events().slice(0, before.length)).toEqual(before);
          expect(run.events().at(-1)).toMatchObject({
            words: "Mind the owl",
            proposedBy: "claude",
          });
          yield* Deferred.succeed(go, undefined);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(types(run.events())).toEqual([
          "stepStarted a",
          "planChanged",
          "stepEnded a",
          "stepStarted b",
          "stepEnded b",
          "stepStarted c",
          "stepEnded c",
          "stepStarted t",
          "checkEnded t",
          "finished",
        ]);
        expect(run.told[1]?.brief).toContain("do b in another way");
        expect(run.told[1]?.brief).toContain("Mind the owl");
      }),
    ),
  );

  live("is refused as a whole, with nothing saved", () =>
    provided(
      Effect.gen(function* () {
        const go = Deferred.makeUnsafe<void>();
        const run = yield* makeRun([agent("a"), agent("b", ["a"])], { a: waits(go) });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* run.until("stepStarted");
          const before = run.events();
          const b = agent("b", ["a"]);
          const begun = "“a” has begun already, so it stays as it is.";
          expect(yield* refusal(change(run.input, [{ ...agent("a"), brief: "no" }, b]))).toBe(
            begun,
          );
          expect(yield* refusal(change(run.input, [agent("z")]))).toBe(begun);
          const inFront = [agent("z"), agent("a", ["z"]), b];
          expect(yield* refusal(change(run.input, inFront))).toBe(begun);
          expect(yield* refusal(change(run.input, [agent("a")], { basedOn: 7 }))).toBe(
            "This workflow has changed since you looked at it.",
          );
          // The checker of drawings says what is wrong with this one.
          const nowhere = yield* refusal(change(run.input, [agent("a"), agent("b", ["gone"])]));
          expect(nowhere).toContain("gone");
          const blank = { ...b, brief: "do {{what}}" };
          expect(yield* refusal(change(run.input, [agent("a"), blank]))).toContain("what");
          expect(run.events()).toEqual(before);
          yield* Effect.forkChild(Effect.ignore(runs.endRun("run-1")));
          yield* run.until("ended");
          expect(yield* refusal(change(run.input, [agent("a")]))).toBe("This run is over.");
          expect(types(run.events()).at(-1)).toBe("ended");
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  live("may keep what the person's own answers brought into it before the run", () =>
    provided(
      Effect.gen(function* () {
        const go = Deferred.makeUnsafe<void>();
        const own = { ...agent("a"), brief: "Explain what {{x}} means" };
        const run = yield* makeRun([own], { a: waits(go) });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* run.until("stepStarted");
          yield* change(run.input, [own, reader("b", ["a"])]);
          yield* Deferred.succeed(go, undefined);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(titles(run)).toEqual(["a", "b"]);
      }),
    ),
  );

  live("counts once when two come at the same moment", () =>
    provided(
      Effect.gen(function* () {
        const go = Deferred.makeUnsafe<void>();
        const run = yield* makeRun([agent("a")], { a: waits(go) });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* run.until("stepStarted");
          const both = yield* Effect.forEach(
            ["x", "y"],
            (id) => Effect.exit(change(run.input, [agent("a"), reader(id, ["a"])])),
            { concurrency: "unbounded" },
          );
          expect(both.map(({ _tag }) => _tag).toSorted()).toEqual(["Failure", "Success"]);
          yield* Deferred.succeed(go, undefined);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(run.told).toHaveLength(2);
      }),
    ),
  );

  live("can lose all that is left, and then the run is done", () =>
    provided(
      Effect.gen(function* () {
        const go = Deferred.makeUnsafe<void>();
        const run = yield* makeRun([agent("a"), agent("b", ["a"])], { a: waits(go) });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* run.until("stepStarted");
          yield* change(run.input, [agent("a")]);
          yield* Deferred.succeed(go, undefined);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(titles(run)).toEqual(["a"]);
      }),
    ),
  );

  live("gets a step before one that waits, and one reader works on beside", () =>
    provided(
      Effect.gen(function* () {
        const go = Deferred.makeUnsafe<void>();
        const steps = [reader("a"), reader("b"), reader("c", ["a", "b"])];
        const run = yield* makeRun(steps, { b: waits(go) });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* run.until("stepEnded");
          const between = [reader("a"), reader("b"), reader("n", ["a", "b"]), reader("c", ["n"])];
          yield* change(run.input, between);
          expect(yield* refusal(change(run.input, [reader("b")], { basedOn: 99 }))).toContain(
            "has changed",
          );
          yield* Deferred.succeed(go, undefined);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        // The two readers start side by side, in any order.
        expect(titles(run).slice(0, 2).toSorted()).toEqual(["a", "b"]);
        expect(titles(run).slice(2)).toEqual(["n", "c"]);
        expect(types(run.events()).filter((one) => one.startsWith("paused"))).toEqual([]);
      }),
    ),
  );

  live("goes on while a loop has sent the work back", () =>
    provided(
      Effect.gen(function* () {
        const go = Deferred.makeUnsafe<void>();
        let looks = 0;
        let builds = 0;
        const loops = [{ from: "look", backTo: "a", max: 2 }];
        const steps = [agent("a"), review("look", ["a"]), agent("end", ["look"])];
        const agents: Record<string, FakeAgent> = {
          a: (step, chat) =>
            ++builds === 1 ? Effect.succeed({ result: "One" }) : waits(go)(step, chat),
          look: () =>
            Effect.succeed(
              ++looks === 1
                ? { result: "No", verdict: "sendBack", mustChange: "Name the owl" }
                : { result: "Good", verdict: "approved" },
            ),
        };
        const run = yield* makeRun(steps, agents, loops);
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* run.until("stepStarted", 3);
          // The review has begun too, although it will look once more.
          const other = [agent("a"), { ...review("look", ["a"]), brief: "Be kind" }];
          expect(yield* refusal(change(run.input, other, { loops }))).toContain("“look” has begun");
          const next = { ...agent("end", ["look"]), brief: "Say goodbye" };
          yield* change(run.input, [agent("a"), review("look", ["a"]), next], { loops });
          yield* Deferred.succeed(go, undefined);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(titles(run)).toEqual(["a", "look", "a", "look", "end"]);
        expect(run.told[4]?.brief).toContain("Say goodbye");
      }),
    ),
  );
});
