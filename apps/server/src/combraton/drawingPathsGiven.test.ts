// The person changes what a step was given and lets it run again on a second path.
import type { GivenChange } from "@combraton/drawing/views";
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
  reviewStep,
  startWork,
  theChat,
  writes,
} from "./drawingPathsTestkit.ts";
import { read } from "./folderTestkit.ts";

const slow = 60_000;
const redo = { stepId: "build", kind: "redo", note: "", by: null } as const;
const text = "Do it with an outbox é.\nNo new table.";

describe("what the person changed", () => {
  it.live(
    "is told to that step in every round, also after a restart, and to nobody else",
    () =>
      Effect.gen(function* () {
        const go = yield* Deferred.make<void>();
        let builds = 0;
        let reviews = 0;
        const build: FakeAgent = (step, chat) => {
          builds += 1;
          const work = writes("built é.txt", () => `try ${builds}`)(step, chat);
          return builds === 2 ? Deferred.await(go).pipe(Effect.andThen(work)) : work;
        };
        const review: FakeAgent = () =>
          Effect.sync(() => {
            reviews += 1;
            return reviews === 2
              ? { result: "Not yet", verdict: "sendBack", mustChange: "Name it" }
              : { result: "Good", verdict: "approved" };
          });
        const agents = { "The build": build, "The review": review };
        const { told, open } = yield* makePlace(agents);
        const steps = [
          agentStep("plan"),
          agentStep("build", { after: ["plan"] }),
          reviewStep("review", ["build"]),
        ];
        const changes: readonly GivenChange[] = [
          { part: "brief", text },
          { part: "goal", text: null },
          { part: "handOff", stepId: "plan", text: "Two keys." },
        ];
        const ids = yield* open((app) =>
          Effect.gen(function* () {
            const { server, until } = app;
            const loops = [{ from: "review", backTo: "build", max: 2 }];
            const work = yield* startWork(app, steps, loops);
            yield* until(work.workId, "first", isOver);
            const second = yield* server.branchFrom({ ...redo, runId: work.runId, changes });
            yield* until(work.workId, "second", (run) => run.steps[1]?.state === "working");
            yield* server.stopStep({ runId: second.runId, stepId: "build" });
            yield* until(work.workId, "second", isPaused);
            return { ...work, second: second.runId };
          }),
        );
        yield* Deferred.succeed(go, undefined);
        yield* open(({ server, until }) =>
          Effect.gen(function* () {
            yield* server.continueRun({ runId: ids.second, redo: false, note: "" });
            yield* until(ids.workId, "second", isOver);
            const ofFirst = yield* server.stepDetails({ ...ids, stepId: "build", round: null });
            expect(ofFirst.brief).toContain("Do the build.");
            expect(ofFirst.parts?.every(({ change }) => change === undefined)).toBe(true);
          }),
        );

        const [first = "", second = ""] = foldersOf(told);
        const briefsOf = (folder: string, title: string) =>
          told
            .filter((one) => one.folder === folder && one.title === title)
            .map((one) => one.brief);
        // Once until the stop, once after the restart, and once more because the review sent it back.
        const changed = briefsOf(second, "The build");
        expect(changed).toHaveLength(3);
        for (const brief of changed) {
          expect(brief).toContain(`# Your step: The build\n${text}\n\n`);
          expect(brief).toContain("Two keys.");
          expect(brief).not.toMatch(/Do the build|Make it good|Did The plan/);
        }
        const others = [...briefsOf(first, "The build"), ...briefsOf(second, "The review")];
        expect(others).toHaveLength(3);
        for (const brief of others) {
          expect(brief).toContain("Make it good");
          expect(brief).toContain("Did The plan");
          expect(brief).not.toMatch(/outbox|Two keys/);
        }
        expect(read(first, "built é.txt")).toBe("try 1");
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "starts in a new chat when the one before it still has what was left out",
    () =>
      Effect.gen(function* () {
        const chat = {
          agent: "claude",
          said: "We sort by date.",
          isInProject: true,
          point: { chatId: theChat },
        } as const;
        for (const [change, isCopy] of [
          [{ part: "brief", text }, true],
          [{ part: "handOff", stepId: "chat", text: null }, false],
        ] as const) {
          const { told, chats, open } = yield* makePlace({
            "The build": writes("built é.txt", () => "built"),
          });
          chats.set(theChat, chat);
          yield* open((app) =>
            Effect.gen(function* () {
              const steps = [
                agentStep("chat"),
                agentStep("build", { after: ["chat"] }),
                checkStep("check", "built é.txt", ["build"]),
              ];
              const { workId, runId } = yield* startWork(app, steps, [], theChat);
              yield* app.until(workId, "first", isOver);
              yield* app.server.branchFrom({ ...redo, runId, changes: [change] });
              yield* app.until(workId, "second", isOver);
            }),
          );
          expect(told.map(({ chatId }) => chatId !== undefined)).toEqual([true, isCopy]);
        }
      }).pipe(onThisComputer),
    slow,
  );
});
