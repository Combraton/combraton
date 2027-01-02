// The person goes on after the end of a run, in the same folder and with the same events before it.
import * as NodeSqliteClient from "@combraton-base/shared/nodeSqliteClient";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as Migrator from "effect/sql/Migrator";

import { DrawingRuns, layerRunLog, migrations, RunLog, RunWork } from "../src/index.ts";
import { agent, check, did, reader, runOf } from "./drawings.ts";
import { change, changed, refusal } from "./plan-kit.ts";
import { live, makeMoves, makeRun, provided, types, writes } from "./run-kit.ts";

describe("a run that goes on after its end", () => {
  live("works in the same folder and log, twice if the person wants, and ends once more", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([agent("a")], { a: writes("a.txt"), b: writes("b.txt") });
        const second = [
          agent("a"),
          reader("look", ["a"]),
          agent("b", ["look"]),
          check("t", ["b"], "test -f b.txt"),
        ];
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* run.until("finished");
          const before = run.events();
          yield* change(run.input, second, { words: "Now the owls" });
          yield* run.until("finished", 2);
          expect(run.events().slice(0, before.length)).toEqual(before);
          const plan = run.events().findIndex(({ type }) => type === "wentOn") + 1;
          expect(yield* refusal(change(run.input, second))).toContain("has changed since");
          expect(yield* refusal(change(run.input, [agent("c")], { basedOn: plan }))).toContain(
            "“a” has begun",
          );
          yield* change(run.input, [...second, reader("c", ["t"])], { basedOn: plan });
          yield* run.until("finished", 3);
        }).pipe(Effect.provide(run.layer));
        expect([...(yield* run.files).keys()].toSorted()).toEqual(["a.txt", "b.txt", "birds.txt"]);
        expect(types(run.events())).toEqual([
          "stepStarted a",
          "stepEnded a",
          "finished",
          "wentOn",
          "stepStarted look",
          "stepEnded look",
          "stepStarted b",
          "stepEnded b",
          "stepStarted t",
          "checkEnded t",
          "finished",
          "wentOn",
          "stepStarted c",
          "stepEnded c",
          "finished",
        ]);
        expect(run.told[1]?.brief).toContain("Now the owls");
        // The result of the work before the end is handed on as in any run.
        expect(run.told[1]?.brief).toContain("Wrote a.txt");
      }),
    ),
  );

  live("never loses a step that comes in at the moment of the end", () =>
    provided(
      Effect.gen(function* () {
        for (let round = 0; round < 10; round += 1) {
          const run = yield* makeRun([agent("a")]);
          yield* Effect.gen(function* () {
            yield* (yield* DrawingRuns).start(run.input);
            yield* run.until("stepEnded");
            yield* change(run.input, [agent("a"), reader("b", ["a"])]);
            const wentOn = types(run.events()).includes("wentOn");
            yield* run.until("finished", wentOn ? 2 : 1);
          }).pipe(Effect.provide(run.layer));
          expect(types(run.events())).toContain("stepEnded b");
          expect(types(run.events()).at(-1)).toBe("finished");
        }
      }),
    ),
  );

  live("leaves the old part without work, and the agents of the new one alone", () =>
    provided(
      Effect.gen(function* () {
        const stopped: string[] = [];
        const steps = [agent("a")];
        const more = [...steps, agent("b", ["a"]), agent("c", ["b"])];
        const moves = yield* makeMoves(steps, {}, (runner) => ({
          ...runner,
          stopStep: (step) => Effect.sync(() => void stopped.push(step.key)),
        }));
        moves.save(...did("a"), { type: "finished" }, changed("wentOn", moves.input, more));
        yield* Effect.gen(function* () {
          const work = yield* RunWork;
          expect(yield* work.move(moves.input)).toBe("over");
          expect(types(moves.events()).at(-1)).toBe("wentOn");
          expect(yield* work.move({ ...moves.input, part: 2 })).toBe("again");
          expect(types(moves.events()).at(-1)).toBe("stepEnded b");
          moves.save(did("c")[0]!);
          expect(yield* work.move(moves.input)).toBe("over");
        }).pipe(Effect.provide(moves.layer));
        expect(stopped).toEqual([]);
      }),
    ),
  );
});

describe("the saved events of a run", () => {
  const layerSaved = layerRunLog.pipe(
    Layer.provide(
      Layer.effectDiscard(
        Migrator.make({})({ loader: Migrator.fromRecord(migrations), table: "migrations" }),
      ),
    ),
    Layer.provide(NodeSqliteClient.layer({ filename: ":memory:" })),
  );
  const input = runOf([agent("a")]);
  const wentOn = changed("wentOn", input, [agent("a"), agent("b", ["a"])], "More");

  it.live("take only a new part after the end, and nothing after the run was given up", () =>
    Effect.gen(function* () {
      const log = yield* RunLog;
      const save = (...events: Parameters<typeof log.append>[1]) =>
        log.decide("run-1", () => Effect.succeed(events));
      expect(yield* save({ type: "finished" })).toBe(true);
      expect(yield* log.append("run-1", [{ type: "ended" }])).toBe(false);
      expect(yield* save({ type: "finished" })).toBe(false);
      expect(yield* save()).toBe(false);
      expect(yield* save(changed("planChanged", input, []))).toBe(false);
      expect(yield* save(wentOn)).toBe(true);
      expect(yield* log.append("run-1", [{ type: "ended" }])).toBe(true);
      expect(yield* save(wentOn)).toBe(false);
      const all = yield* log.read("run-1");
      expect(all.map(({ number, event }) => [number, event.type])).toEqual([
        [1, "finished"],
        [2, "wentOn"],
        [3, "ended"],
      ]);
      // Word for word, and with who made it.
      expect(all[1]?.event).toEqual(wentOn);
      const told = yield* Stream.runCollect(log.follow("run-1"));
      expect([...told]).toEqual(all);
    }).pipe(Effect.provide(layerSaved)),
  );

  it.live("are looked at and saved in one go", () =>
    Effect.gen(function* () {
      const log = yield* RunLog;
      // Each of them saves only when it finds nothing. Together they would all find nothing.
      const saves = yield* Effect.replicateEffect(
        log.decide("run-1", (events) =>
          Effect.as(Effect.yieldNow, events.length === 0 ? [wentOn] : []),
        ),
        5,
        { concurrency: "unbounded" },
      );
      expect(saves.filter((isSaved) => isSaved)).toHaveLength(1);
    }).pipe(Effect.provide(layerSaved)),
  );
});
