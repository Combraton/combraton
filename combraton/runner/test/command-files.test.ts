// The end of a command names the files before and after it, before the next step can start.
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { DrawingRuns, RunnerError } from "../src/index.ts";
import { check } from "./drawings.ts";
import { live, makeRun, provided } from "./run-kit.ts";

live("a command says which files it changed and added, and the next one begins there", () =>
  provided(
    Effect.gen(function* () {
      const many = Array.from({ length: 25 }, (_, index) => `new-${index}.txt`).join(" ");
      const steps = [
        check("one", [], `sh -c "echo owl > birds.txt; touch ${many}"`),
        check("two", ["one"], "true"),
      ];
      const run = yield* makeRun(steps);
      yield* Effect.gen(function* () {
        yield* (yield* DrawingRuns).start(run.input);
        yield* run.until("finished");
      }).pipe(Effect.provide(run.layer));
      const [one, two] = run
        .events()
        .flatMap((event) => (event.type === "checkEnded" ? [event.files] : []));
      expect(one?.changed).toEqual({ paths: ["birds.txt"], count: 1 });
      expect(one?.added.count).toBe(25);
      expect(one?.added.paths).toHaveLength(20);
      expect(one?.before).not.toBe(one?.after);
      expect(two).toEqual({
        before: one?.after,
        after: one?.after,
        changed: { paths: [], count: 0 },
        added: { paths: [], count: 0 },
      });
    }),
  ),
);

live("a run goes on when nobody can look at the files after a command", () =>
  provided(
    Effect.gen(function* () {
      const run = yield* makeRun(
        [check("one", [], "true")],
        {},
        [],
        (runner) => runner,
        (folders) => ({
          ...folders,
          since: () => Effect.fail(new RunnerError({ why: "failed", message: "Not now." })),
        }),
      );
      yield* Effect.gen(function* () {
        yield* (yield* DrawingRuns).start(run.input);
        yield* run.until("finished");
      }).pipe(Effect.provide(run.layer));
      const end = run.events().find(({ type }) => type === "checkEnded");
      expect(end).toMatchObject({ exitCode: 0 });
      expect(end).not.toHaveProperty("files");
    }),
  ),
);
