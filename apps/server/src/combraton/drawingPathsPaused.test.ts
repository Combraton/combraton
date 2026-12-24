// Taking what a paused path did so far, and never what it did after the person looked.
import type { FakeAgent } from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import {
  agentStep,
  checkStep,
  isOver,
  isPaused,
  makePlace,
  onThisComputer,
  startWork,
  writes,
} from "./drawingPathsTestkit.ts";
import { read, readProject } from "./folderTestkit.ts";

const steps = [
  agentStep("plan"),
  agentStep("build", { after: ["plan"] }),
  checkStep("check", "never there.txt", ["build"]),
  agentStep("polish", { after: ["check"] }),
  checkStep("last check", "built é.txt", ["polish"]),
];
const plans = writes("plan of today.txt", () => "the plan");
const builds = writes("built é.txt", () => "built");

const slow = 60_000;

describe("a merge of a paused path", () => {
  it.live(
    "refuses a list from before it went on, touches nothing, and takes the new one",
    () =>
      Effect.gen(function* () {
        const go = yield* Deferred.make<void>();
        const waits: FakeAgent = (step, chat) =>
          Deferred.await(go).pipe(Effect.andThen(builds(step, chat)));
        const { project, open } = yield* makePlace({ "The plan": plans, "The build": waits });
        const mine = yield* readProject(project.folder);
        yield* open((app) =>
          Effect.gen(function* () {
            const { server, until } = app;
            const { workId, runId } = yield* startWork(app, steps);
            yield* until(workId, "first", (now) => now.steps[1]?.state === "working");
            const early = yield* Effect.flip(server.toMerge({ runId }));
            expect(early.message).toBe("This path is still at work.");
            yield* server.stopStep({ runId, stepId: "build" });
            yield* until(workId, "first", isPaused);
            const old = yield* server.toMerge({ runId });
            expect(old.files.map(({ path }) => path)).toEqual(["plan of today.txt"]);

            // It goes on in another window, and pauses again because the check fails.
            yield* Deferred.succeed(go, undefined);
            yield* server.continueRun({ runId, redo: false, note: "" });
            yield* until(
              workId,
              "first",
              (now) => isPaused(now) && now.steps[2]?.state === "failed",
            );
            expect(yield* server.merge({ runId, seen: old.state })).toEqual({ result: "notSeen" });
            expect(yield* readProject(project.folder)).toEqual(mine);
            yield* until(workId, "first", isPaused);

            const list = yield* server.toMerge({ runId });
            expect(list.files.map(({ path }) => path)).toEqual([
              "built é.txt",
              "plan of today.txt",
            ]);
            expect(list.notProved).toContain('"The check" did not pass.');
            expect(list.notProved).toContain('"The polish" did not run.');
            const merged = yield* server.merge({ runId, seen: list.state });
            expect(merged).toMatchObject({
              result: "merged",
              files: ["built é.txt", "plan of today.txt"],
            });
            expect(read(project.folder, "built é.txt")).toBe("built");

            // Nothing goes on behind what the person took.
            const over = yield* until(workId, "first", isOver);
            expect(over).toMatchObject({ state: "ended", mergedAt: expect.any(String) });
            const receipt = yield* server.receipt({ runId });
            expect(receipt.notProved).toEqual(list.notProved);
            const more = server.continueRun({ runId, redo: false, note: "" });
            expect((yield* Effect.flip(more)).reason).toBe("notNow");
            expect(yield* server.merge({ runId, seen: list.state })).toEqual(merged);
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );
});
