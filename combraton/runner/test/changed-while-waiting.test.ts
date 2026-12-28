// The person changes the drawing while the run waits for them or stands still.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { DrawingRuns, RunnerError } from "../src/index.ts";
import { agent, question, reader } from "./drawings.ts";
import { change, refusal } from "./plan-kit.ts";
import { live, makeRun, provided, types } from "./run-kit.ts";

type Run = Effect.Success<ReturnType<typeof makeRun>>;

const answer = Effect.fnUntraced(function* (run: Run, kind: "asked" | "permissionAsked") {
  const asked = yield* run.until(kind);
  const requestId = "requestId" in asked ? asked.requestId : "";
  const given =
    kind === "asked" ? { kind: "choose" as const, index: 0 } : { kind: "allow" as const };
  yield* (yield* DrawingRuns).answer({ runId: "run-1", requestId, answer: given });
});

const titles = (run: Run) => run.told.map(({ title }) => title);

describe("a drawing that changes while the run waits for the person", () => {
  live("leaves an open question alone, and has a new step behind it", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([question("q")]);
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* run.until("asked");
          expect(yield* refusal(change(run.input, [agent("a")]))).toContain("“q” has begun");
          yield* change(run.input, [question("q"), reader("end", ["q"])]);
          yield* answer(run, "asked");
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(types(run.events()).slice(1)).toEqual([
          "asked q",
          "planChanged",
          "answered q",
          "stepStarted end",
          "stepEnded end",
          "finished",
        ]);
      }),
    ),
  );

  live("leaves an open permission alone, and the agent gets its yes", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([agent("a"), agent("b", ["a"])], {
          a: (_, chat) =>
            chat.ask({ kind: "permission", title: "May I?", detail: "npm ci" }).pipe(
              Effect.flatMap(chat.allowed),
              Effect.map((may) => ({ result: `May: ${may}` })),
            ),
        });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* run.until("permissionAsked");
          yield* change(run.input, [agent("a"), reader("c", ["a"])]);
          yield* answer(run, "permissionAsked");
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(titles(run)).toEqual(["a", "c"]);
        const ended = run.events().find((event) => event.type === "stepEnded");
        expect(ended).toMatchObject({ end: { result: "May: true" } });
      }),
    ),
  );

  live("stays paused, and goes on with the step as it is now", () =>
    provided(
      Effect.gen(function* () {
        let saves = 0;
        const full = new RunnerError({ why: "failed", message: "The disk is full." });
        const steps = [agent("a"), agent("b", ["a"])];
        const run = yield* makeRun(steps, {}, [], undefined, (folders) => ({
          ...folders,
          // Before the second step, so that nothing of it has begun.
          save: (folder) => (++saves === 2 ? Effect.fail(full) : folders.save(folder)),
        }));
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          expect(yield* run.until("paused")).toMatchObject({ stepId: "b" });
          yield* change(run.input, [agent("a"), reader("c", ["a"])]);
          // Only the person ends a pause. The step it paused at is gone.
          expect(types(run.events()).at(-1)).toBe("planChanged");
          yield* runs.continueRun({ runId: "run-1", redo: false, note: "Free now" });
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(titles(run)).toEqual(["a", "c"]);
        expect(run.told[1]?.brief).toContain("Free now");
      }),
    ),
  );

  live("keeps a step whose agent could not start, because its start was announced", () =>
    provided(
      Effect.gen(function* () {
        let starts = 0;
        const out = new RunnerError({ why: "signedOut", message: "Sign in to Claude." });
        const run = yield* makeRun([agent("a"), agent("b", ["a"])], {}, [], (runner) => ({
          ...runner,
          startStep: (step) => (++starts === 1 ? Effect.fail(out) : runner.startStep(step)),
        }));
        const other = { ...agent("a"), agent: "codex" as const };
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* run.until("paused");
          expect(yield* refusal(change(run.input, [other]))).toContain("“a” has begun");
          yield* change(run.input, [agent("a"), reader("c", ["a"])]);
          yield* runs.continueRun({ runId: "run-1", redo: false, note: "" });
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(titles(run)).toEqual(["a", "c"]);
      }),
    ),
  );
});
