import { describe, expect } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import { DrawingRuns } from "../src/index.ts";
import { readFolder } from "../src/testing/folder-files.ts";
import { agent, check, question, reader, review } from "./drawings.ts";
import { live, makeRun, provided, put, types, writes } from "./run-kit.ts";

describe("a whole run", () => {
  live("does the steps in order, sends work back, and finishes", () =>
    provided(
      Effect.gen(function* () {
        let looks = 0;
        const run = yield* makeRun(
          [
            agent("build"),
            check("test", ["build"], `sh -c "test -f new.txt && echo é"`),
            review("look", ["test"]),
          ],
          {
            build: writes("new.txt"),
            look: () =>
              Effect.succeed(
                ++looks === 1
                  ? { result: "Not yet", verdict: "sendBack", mustChange: "Name the owl" }
                  : { result: "Good", verdict: "approved" },
              ),
          },
          [{ from: "look", backTo: "build", max: 2 }],
        );
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));

        const round = ["build", "test", "look"].flatMap((id) => [
          `stepStarted ${id}`,
          id === "test" ? "checkEnded test" : `stepEnded ${id}`,
        ]);
        expect(types(run.events())).toEqual([...round, "sentBack", ...round, "finished"]);
        expect(run.told[2]?.brief).toContain("Name the owl");
        // The second round goes on in the same chat, and the brief is saved word for word.
        const starts = run.events().filter((event) => event.type === "stepStarted");
        expect(starts[3]).toMatchObject({ chatId: starts[0]?.chatId, brief: run.told[2]?.brief });
        const checked = run.events().find((event) => event.type === "checkEnded");
        expect(checked).toMatchObject({ exitCode: 0, output: "é\n" });
      }),
    ),
  );

  live("undoes what two readers changed, at the end of both", () =>
    provided(
      Effect.gen(function* () {
        // Reader b goes on only when a has written, so this ends only if they work side by side.
        const aEnded = Deferred.makeUnsafe<void>();
        const run = yield* makeRun([reader("a"), reader("b"), agent("c", ["a", "b"])], {
          a: (step, chat) =>
            Effect.tap(writes("from a.txt")(step, chat), () => Deferred.succeed(aEnded, undefined)),
          b: ({ folder }) =>
            put(folder, "birds.txt", "owl\n").pipe(
              Effect.andThen(Deferred.await(aEnded)),
              Effect.as({ result: "Read" }),
            ),
        });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(Object.fromEntries(yield* run.files)).toEqual({ "birds.txt": "robin\n" });
        const undone = run
          .events()
          .flatMap((event) => (event.type === "changesUndone" ? event.files : []));
        expect(new Set(undone)).toEqual(new Set(["birds.txt", "from a.txt"]));
        // Both started before one ended, and the next one started after the files were back.
        expect(types(run.events()).slice(0, 2).toSorted()).toEqual([
          "stepStarted a",
          "stepStarted b",
        ]);
        expect(types(run.events()).lastIndexOf("changesUndone b")).toBeLessThan(
          types(run.events()).indexOf("stepStarted c"),
        );
      }),
    ),
  );

  live("puts the files back after a crash, starts a new chat, and pauses at the second crash", () =>
    provided(
      Effect.gen(function* () {
        const seen: string[][] = [];
        const run = yield* makeRun([agent("build")], {
          build: Effect.fnUntraced(function* ({ folder }) {
            seen.push([...(yield* readFolder(folder)).keys()]);
            yield* put(folder, "half.txt", "half");
            return yield* Effect.die("crash");
          }),
        });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* run.until("paused");
        }).pipe(Effect.provide(run.layer));
        expect(seen).toEqual([["birds.txt"], ["birds.txt"]]);
        expect(types(run.events())).toEqual([
          "stepStarted build",
          "agentRestarted build",
          "stepEnded build",
          "paused build",
        ]);
        expect(run.events().at(-1)).toMatchObject({ why: "crashed" });
        const [first, second] = run
          .events()
          .flatMap((event) =>
            event.type === "stepStarted" || event.type === "agentRestarted" ? [event.chatId] : [],
          );
        expect(second).not.toBe(first);
      }),
    ),
  );
});

describe("trouble", () => {
  live("pauses when the folder is gone", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([agent("a")]);
        const gone = { ...run.input, folder: `${run.folder}/not there` };
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(gone);
          expect(yield* run.until("paused")).toMatchObject({ stepId: "a", why: "folderMissing" });
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  live("says that a run or a request is not there", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([question("ask")]);
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          const goOn = runs.continueRun({ runId: "run-1", redo: false, note: "" });
          expect(yield* Effect.flip(goOn)).toMatchObject({ why: "notFound" });
          yield* runs.start(run.input);
          yield* run.until("asked");
          const step = { runId: "run-1", stepId: "ask" };
          expect(yield* Effect.flip(runs.stopStep(step))).toMatchObject({ why: "notNow" });
          const answer = { kind: "choose", index: 0 } as const;
          expect(
            yield* Effect.flip(runs.answer({ runId: "run-1", requestId: "x", answer })),
          ).toMatchObject({ why: "notFound" });
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );
});
