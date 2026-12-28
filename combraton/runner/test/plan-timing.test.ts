// The drawing changes at the worst moments: while a move has decided and nothing of it is saved yet.
import type { Step } from "@combraton/drawing";
import { describe, expect } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { DrawingRuns, layerRunWork, type RunEvent, RunLog, RunWork } from "../src/index.ts";
import { agent, check, checked, did, question, reader, review, unhappy } from "./drawings.ts";
import { change, changed, refusal } from "./plan-kit.ts";
import { live, makeMoves, makeRun, provided, types } from "./run-kit.ts";

type Moves = Effect.Success<ReturnType<typeof makeMoves>>;

/** The work of a run in which this happens right after a move has read the events. */
const workWith = (moves: Moves, rightAfter: readonly RunEvent[]) =>
  Effect.gen(function* () {
    const log = yield* RunLog;
    let isFirst = true;
    const late = RunLog.of({
      ...log,
      read: (runId) =>
        Effect.tap(log.read(runId), () =>
          Effect.sync(() => {
            if (isFirst) moves.save(...rightAfter);
            isFirst = false;
          }),
        ),
    });
    const layer = layerRunWork.pipe(Layer.provide(Layer.succeed(RunLog, late)), Layer.fresh);
    return yield* RunWork.pipe(Effect.provide(layer));
  });

/** What a move would save here, and the changed drawing after which that must not be saved. */
const moments: readonly (readonly [
  string,
  readonly [Step, ...Step[]],
  readonly RunEvent[],
  readonly Step[],
])[] = [
  ["the end", [agent("a")], did("a"), [agent("a"), agent("b", ["a"])]],
  [
    "a pause at a failed check",
    [agent("a"), check("t", ["a"], "npm test")],
    [...did("a"), ...checked("t", 1)],
    [agent("a"), check("t", ["a"], "npm test"), agent("b", ["t"])],
  ],
  [
    "a way back",
    [agent("a"), question("q", ["a"])],
    [
      ...did("a"),
      { type: "asked", requestId: "1", stepId: "q" },
      { type: "answered", requestId: "1", stepId: "q", answer: { kind: "sendBack", note: "No" } },
    ],
    [agent("a"), question("q", ["a"]), agent("b", ["q"])],
  ],
  [
    "the end that an answer chose",
    [question("q")],
    [
      { type: "asked", requestId: "1", stepId: "q" },
      { type: "answered", requestId: "1", stepId: "q", answer: { kind: "choose", index: 1 } },
    ],
    [question("q"), agent("b", ["q"])],
  ],
  ["a question", [agent("a"), question("q", ["a"])], did("a"), [agent("a"), agent("b", ["a"])]],
  ["a check", [agent("a"), check("t", ["a"], "true")], did("a"), [agent("a"), agent("b", ["a"])]],
  ["an agent", [agent("a"), agent("b", ["a"])], did("a"), [agent("a"), agent("c", ["a"])]],
];

describe("a drawing that changes after a move has looked", () => {
  for (const [name, steps, events, next] of moments) {
    live(`keeps ${name} from being saved`, () =>
      provided(
        Effect.gen(function* () {
          const moves = yield* makeMoves(steps);
          moves.save(...events);
          yield* Effect.gen(function* () {
            const work = yield* workWith(moves, [changed("planChanged", moves.input, next)]);
            // Not "wait" or "over": the next move looks at the new drawing.
            expect(yield* work.move(moves.input)).toBe("again");
            expect(moves.events().at(-1)?.type).toBe("planChanged");
            expect(moves.events()).toHaveLength(events.length + 1);
            yield* work.move(moves.input);
            expect(moves.events().length).toBeGreaterThan(events.length + 1);
          }).pipe(Effect.provide(moves.layer));
        }),
      ),
    );
  }

  live("still counts the round of an agent that had begun, and its second agent", () =>
    provided(
      Effect.gen(function* () {
        let starts = 0;
        const crashed = Deferred.makeUnsafe<void>();
        const go = Deferred.makeUnsafe<void>();
        const run = yield* makeRun([agent("a"), agent("b", ["a"])], {
          a: () =>
            ++starts === 1
              ? Deferred.succeed(crashed, undefined).pipe(
                  Effect.andThen(Deferred.await(go)),
                  Effect.andThen(Effect.die("crash")),
                )
              : Effect.succeed({ result: "Done now" }),
        });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* Deferred.await(crashed);
          yield* run.until("stepStarted");
          yield* change(run.input, [agent("a"), reader("c", ["a"])]);
          yield* Deferred.succeed(go, undefined);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(types(run.events())).toEqual([
          "stepStarted a",
          "planChanged",
          "agentRestarted a",
          "stepEnded a",
          "stepStarted c",
          "stepEnded c",
          "finished",
        ]);
      }),
    ),
  );

  live("reaches a step that was about to start, with the words of the person", () =>
    provided(
      Effect.gen(function* () {
        const saving = Deferred.makeUnsafe<void>();
        const isChanged = Deferred.makeUnsafe<void>();
        let saves = 0;
        const steps = [agent("a"), reader("b", ["a"]), reader("c", ["a"])];
        const run = yield* makeRun(steps, {}, [], undefined, (folders) => ({
          ...folders,
          save: (folder) =>
            ++saves === 2
              ? Deferred.succeed(saving, undefined).pipe(
                  Effect.andThen(Deferred.await(isChanged)),
                  Effect.andThen(folders.save(folder)),
                )
              : folders.save(folder),
        }));
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* Deferred.await(saving);
          const next = [agent("a"), reader("b", ["a"]), { ...reader("c", ["a"]), brief: "Newer" }];
          yield* change(run.input, next, { words: "Mind the owl" });
          yield* Deferred.succeed(isChanged, undefined);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        const [, b, c] = run.told.toSorted((one, other) => one.title.localeCompare(other.title));
        expect(run.told).toHaveLength(3);
        // This one stayed the same, and must be told all the same what the person said with it.
        expect(b?.brief).toContain("Mind the owl");
        expect(c?.brief).toContain("Newer");
        expect(types(run.events()).filter((one) => one.startsWith("paused"))).toEqual([]);
      }),
    ),
  );

  live("is refused once the start of the step is announced", () =>
    provided(
      Effect.gen(function* () {
        const starting = Deferred.makeUnsafe<void>();
        const go = Deferred.makeUnsafe<void>();
        const run = yield* makeRun([agent("a")], {}, [], (runner) => ({
          ...runner,
          startStep: (step) =>
            Deferred.succeed(starting, undefined).pipe(
              Effect.andThen(Deferred.await(go)),
              Effect.andThen(runner.startStep(step)),
            ),
        }));
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* Deferred.await(starting);
          const late = change(run.input, [{ ...agent("a"), brief: "late" }]);
          expect(yield* refusal(late)).toContain("“a” has begun");
          yield* Deferred.succeed(go, undefined);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(run.told).toHaveLength(1);
        expect(run.told[0]?.brief).toContain("do a");
      }),
    ),
  );

  live("leaves one clear end when a stop, an end and a change come at once", () =>
    provided(
      Effect.gen(function* () {
        for (let round = 0; round < 5; round += 1) {
          const run = yield* makeRun([agent("a"), agent("b", ["a"])], { a: () => Effect.never });
          yield* Effect.gen(function* () {
            const runs = yield* DrawingRuns;
            yield* runs.start(run.input);
            yield* run.until("stepStarted");
            const all = [
              runs.stopStep({ runId: "run-1", stepId: "a" }),
              change(run.input, [agent("a"), reader("c", ["a"])]),
              runs.endRun("run-1"),
            ];
            const orders = all.map((_, index) => all[(index + round) % all.length]!);
            yield* Effect.forEach(orders, Effect.exit, { concurrency: "unbounded" });
          }).pipe(Effect.provide(run.layer));
          const starts = types(run.events()).filter((one) => one.startsWith("stepStarted"));
          expect(starts).toEqual(["stepStarted a"]);
          const kinds = run.events().map(({ type }) => type);
          expect(kinds.at(-1)).toBe("ended");
          expect(kinds.filter((type) => type === "ended")).toHaveLength(1);
        }
      }),
    ),
  );

  live("does not stop the agents of the new part when the old one was just over", () =>
    provided(
      Effect.gen(function* () {
        const stopped: string[] = [];
        const moves = yield* makeMoves([agent("a")], {}, (runner) => ({
          ...runner,
          stopStep: (step) => Effect.sync(() => void stopped.push(step.key)),
        }));
        moves.save(...did("a"), { type: "finished" });
        const wentOn = changed("wentOn", moves.input, [agent("a"), agent("b", ["a"])]);
        yield* Effect.gen(function* () {
          const work = yield* workWith(moves, [wentOn, did("b")[0]!]);
          expect(yield* work.move(moves.input)).toBe("over");
        }).pipe(Effect.provide(moves.layer));
        expect(types(moves.events()).at(-1)).toBe("stepStarted b");
        expect(stopped).toEqual([]);
      }),
    ),
  );

  live("saves nothing that a move decided once the run was given up", () =>
    provided(
      Effect.gen(function* () {
        const moves = yield* makeMoves([agent("a")]);
        moves.save(...did("a"));
        yield* Effect.gen(function* () {
          const work = yield* workWith(moves, [{ type: "ended" }]);
          yield* work.move(moves.input);
          expect(yield* work.move(moves.input)).toBe("over");
        }).pipe(Effect.provide(moves.layer));
        expect(types(moves.events())).toEqual(["stepStarted a", "stepEnded a", "ended"]);
      }),
    ),
  );

  live("does not make a review send work back by the old drawing", () =>
    provided(
      Effect.gen(function* () {
        const steps = [agent("a"), review("look", ["a"])];
        const moves = yield* makeMoves(steps);
        moves.save(...did("a"), ...did("look", 1, unhappy));
        yield* Effect.gen(function* () {
          const more = [...steps, agent("b", ["look"])];
          const work = yield* workWith(moves, [changed("planChanged", moves.input, more)]);
          yield* work.move(moves.input);
          yield* work.move(moves.input);
          expect(types(moves.events()).at(-1)).toBe("stepEnded b");
        }).pipe(Effect.provide(moves.layer));
      }),
    ),
  );
});
