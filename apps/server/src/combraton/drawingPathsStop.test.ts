// Stopping a step, then going on, doing it again on a second path, or ending the path.
import type { FakeAgent } from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import {
  agentStep,
  checkStep,
  foldersOf,
  isOver,
  isPaused,
  makePlace,
  onThisComputer,
  startWork,
  writes,
} from "./drawingPathsTestkit.ts";
import { read, readProject, write } from "./folderTestkit.ts";

const slow = 60_000;
const steps = [
  agentStep("plan"),
  agentStep("build", { after: ["plan"] }),
  checkStep("check", "built é.txt", ["build"]),
];
const builds = writes("built é.txt", () => "built");
const plans = writes("plan of today.txt", () => "the plan");

describe("a step that was stopped", () => {
  it.live(
    "goes on, is done again or ends its path, on both paths",
    () =>
      Effect.gen(function* () {
        const go = yield* Deferred.make<void>();
        const waits: FakeAgent = (step, chat) => {
          write(step.folder, "half done é.txt", "half\n");
          return Deferred.await(go).pipe(Effect.andThen(builds(step, chat)));
        };
        const { project, told, open } = yield* makePlace({ "The plan": plans, "The build": waits });
        const mine = yield* readProject(project.folder);
        yield* open((app) =>
          Effect.gen(function* () {
            const { server, until } = app;
            const { workId, runId } = yield* startWork(app, steps);
            const stop = Effect.fnUntraced(function* (path: "first" | "second") {
              const run = yield* until(workId, path, (now) => now.steps[1]?.state === "working");
              yield* server.stopStep({ runId: run.runId, stepId: "build" });
              yield* until(workId, path, isPaused);
              return run.runId;
            });
            yield* stop("first");
            const paused = yield* Effect.flip(server.toMerge({ runId }));
            expect(paused.message).toBe("This path is paused.");
            // The stopped step again on a second path, while the first one waits.
            yield* server.branchFrom({
              runId,
              stepId: "build",
              kind: "redo",
              note: "",
              by: null,
            });
            const second = yield* stop("second");
            const [first = "", other = ""] = foldersOf(told);
            expect(read(other, "plan of today.txt")).toBe("the plan");

            yield* Deferred.succeed(go, undefined);
            yield* server.continueRun({ runId: second, redo: false, note: "" });
            yield* until(workId, "second", isOver);
            expect(read(first, "built é.txt")).toBeNull();

            yield* server.endRun({ runId });
            const ended = yield* until(workId, "first", isOver);
            expect(ended.state).toBe("ended");
            // The folder and the receipt stay, and it can still be compared.
            expect(read(first, "half done é.txt")).toBe("half\n");
            const { notProved } = yield* server.receipt({ runId });
            expect(notProved).toEqual([
              'Nothing checked what "The plan" changed.',
              '"The build" was stopped before its end.',
              '"The check" did not run.',
            ]);
            const { paths } = yield* server.compare({ workId });
            expect(paths[0]).toMatchObject({ notProved, checksPassed: 0, checksFailed: 0 });
            expect(paths[0].wentWrong).toEqual(['"The build" was stopped once.']);
            expect(paths[1].checksPassed).toBe(1);
          }),
        );
        expect(yield* readProject(project.folder)).toEqual(mine);
      }).pipe(onThisComputer),
    slow,
  );
});
