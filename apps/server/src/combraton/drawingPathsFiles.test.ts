// The files of a run with a real repository: what each step changed in one file, while the second of
// two steps still works, and after the end.
// oxlint-disable effecttsgo/node-builtin-import -- an agent of these tests moves a file itself
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import {
  agentStep,
  checkStep,
  isOver,
  makePlace,
  onThisComputer,
  startWork,
  writes,
} from "./drawingPathsTestkit.ts";
import { write } from "./folderTestkit.ts";

const slow = 60_000;

it.live(
  "a file that the second step moved and changed belongs to both, each with its own lines",
  () =>
    Effect.gen(function* () {
      const made = "one\ntwo\nthree\nfour\nfive\nsix\n";
      const { open } = yield* makePlace({
        "The first": writes("a.txt", () => made),
        "The second": ({ folder }) =>
          Effect.sync(() => {
            NodeFS.rmSync(NodePath.join(folder, "a.txt"));
            write(folder, "deep/b.txt", made.replace("six", "seven"));
            return { result: "Moved it" };
          }),
      });
      yield* open((app) =>
        Effect.gen(function* () {
          const { server, until } = app;
          const { workId, runId } = yield* startWork(app, [
            agentStep("first"),
            agentStep("second", { after: ["first"] }),
            checkStep("check", "deep/b.txt", ["second"]),
          ]);
          yield* until(workId, "first", isOver);
          const { files } = yield* server.runFiles({ runId });
          expect(files.map(({ path, how, steps }) => [path, how, steps])).toEqual([
            ["deep/b.txt", "added", ["first", "second"]],
          ]);
          const linesOf = (stepId: string) =>
            server.runFileLines({ runId, path: "deep/b.txt", stepId, round: null });
          const first = yield* linesOf("first");
          expect(first).toMatchObject({ path: "a.txt", how: "added", added: 6 });
          expect(first.patch).toContain("+six\n");
          const second = yield* linesOf("second");
          const moved = { path: "deep/b.txt", movedFrom: "a.txt", how: "renamed" };
          expect(second).toMatchObject({ ...moved, added: 1, removed: 1 });
          expect(second.patch).toContain("-six\n+seven\n");
        }),
      );
    }).pipe(onThisComputer),
  slow,
);

const file = "changed.txt";
const steps = [
  agentStep("first"),
  agentStep("second", { after: ["first"] }),
  checkStep("check", file, ["second"]),
];

it.live(
  "two steps that changed one file show their own lines, and the run shows all of them",
  () =>
    Effect.gen(function* () {
      const [wrote, mayEnd] = [yield* Deferred.make<void>(), yield* Deferred.make<void>()];
      const { open } = yield* makePlace({
        "The first": writes(file, () => "one of the first step\nsecond line\n"),
        "The second": ({ folder }) =>
          Effect.gen(function* () {
            write(folder, file, "one of the first step\ntwo of the second step\n");
            write(folder, "new ü.txt", "new\n");
            yield* Deferred.succeed(wrote, undefined);
            yield* Deferred.await(mayEnd);
            return { result: "Wrote the second line" };
          }),
      });
      yield* open((app) =>
        Effect.gen(function* () {
          const { server, until } = app;
          const { workId, runId } = yield* startWork(app, steps);
          const linesOf = (stepId: string | null) =>
            Effect.map(
              server.runFileLines({ runId, path: file, stepId, round: null }),
              ({ patch }) => (patch ?? "").split("\n").filter((line) => /^[+-](?![+-])/.test(line)),
            );
          const changesOf = (stepId: string) =>
            Effect.map(server.stepDetails({ runId, stepId, round: null }), ({ changedFiles }) =>
              changedFiles.map(({ path }) => path),
            );
          const own = {
            first: ["-changed", "+one of the first step"],
            second: ["-second line", "+two of the second step"],
          };
          const looksRight = Effect.gen(function* () {
            const { place, files } = yield* server.runFiles({ runId });
            expect(place.kind).toBe("copy");
            expect(files.map(({ path, how, steps }) => [path, how, steps]).toSorted()).toEqual([
              [file, "changed", ["first", "second"]],
              ["new ü.txt", "added", ["second"]],
            ]);
            expect(yield* linesOf("first")).toEqual(own.first);
            expect(yield* linesOf("second")).toEqual(own.second);
            expect(yield* linesOf(null)).toEqual([
              "-changed",
              "-second line",
              "+one of the first step",
              "+two of the second step",
            ]);
            expect(yield* changesOf("first")).toEqual([file]);
            expect((yield* changesOf("second")).toSorted()).toEqual([file, "new ü.txt"]);
          });

          yield* Deferred.await(wrote);
          yield* looksRight;
          yield* Deferred.succeed(mayEnd, undefined);
          yield* until(workId, "first", isOver);
          yield* looksRight;
        }),
      );
    }).pipe(onThisComputer),
  slow,
);
