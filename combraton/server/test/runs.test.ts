import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as NodeServices from "@effect/platform-node/NodeServices";

import type { Handlers } from "../src/index.ts";
import { answers, asks, proved, started, workflow } from "./examples.ts";
import {
  createWork,
  goal,
  makeTestPlace,
  nowHas,
  projectId,
  pushAll,
  runStateIs,
  setup,
  startWork,
  watchUntil,
} from "./testkit.ts";

describe("a run", () => {
  it.live("goes from Run to its receipt, with a question in between", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* startWork(server);
          yield* pushAll(place, runId, [...proved, started("decide"), asks]);
          const asking = yield* watchUntil(server, workId, runStateIs("needsYou"));
          expect(asking.runs[0]?.requests).toMatchObject([
            { kind: "question", requestId: "request-2", title: "Keep this work?" },
          ]);
          const answer = { kind: "choose", index: 0 } as const;
          yield* server.answer({ runId, requestId: "request-2", answer });
          yield* pushAll(place, runId, [answers(0), { type: "finished" }]);
          const done = yield* watchUntil(server, workId, runStateIs("done"));
          expect(done).toMatchObject({ state: "done", goal, title: "Mend the login" });

          expect(yield* server.receipt({ runId })).toMatchObject({
            asked: goal,
            proved: [{ name: "Login tests", command: "npm test", line: "38 tests passed." }],
            notProved: [],
            cost: 0.25,
            costMissingFor: ["claude"],
          });
          const orders = yield* place.runner.orders;
          expect(orders).toMatchObject([
            { order: "start", input: { runId, goal, workflow } },
            { order: "answer", input: { runId, requestId: "request-2", answer } },
          ]);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("starts once when Run is clicked twice, and gets a folder of its own", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const fs = yield* FileSystem.FileSystem;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup });
          const { workId } = yield* createWork(server);
          const click = server.startRun({ workId, seen: 1 });
          const [first, second] = yield* Effect.all([click, click], { concurrency: 2 });
          expect(second).toEqual(first);
          yield* watchUntil(server, workId, nowHas("The next step starts"));
          const orders = yield* place.runner.orders;
          expect(orders.map(({ order }) => order)).toEqual(["start"]);
          const folder = orders[0]?.order === "start" ? orders[0].input.folder : "";
          expect(folder).not.toContain(place.project);
          // Only this one ignored file, because the person said yes to it.
          expect(yield* fs.readFileString(`${folder}/.env`)).toBe("x");
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.live("keeps the drawing it started with, and the next run takes the new one", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* startWork(server);
          const [build, ...others] = workflow.steps;
          if (build?.kind !== "agent") throw new Error("The first step has an agent.");
          const steps = [{ ...build, agent: "minimax" as const }, ...others];
          const changed = { ...workflow, name: "Mend it better", steps };
          const { change } = yield* server.changeWorkflow({
            workId,
            basedOn: 1,
            workflow: changed,
            values: {},
          });
          expect(change?.sentence).toMatch(
            /MiniMax.*\. The run that goes on now keeps its drawing\. The next one takes this\.$/,
          );
          const between = yield* watchUntil(server, workId, () => true);
          expect([between.workflow?.name, between.runs[0]?.workflow.name]).toEqual([
            "Mend it better",
            "Mend the login",
          ]);
          const refused = yield* Effect.flip(server.startRun({ workId, seen: 2 }));
          expect(refused.reason).toBe("notNow");

          yield* place.runner.push(runId, { type: "finished" });
          yield* watchUntil(server, workId, runStateIs("done"));
          const second = yield* server.runAgain({ workId, seen: 2, number: 2 });
          expect(second.runId).not.toBe(runId);
          const after = yield* watchUntil(server, workId, () => true);
          expect(after.runs.map((run) => [run.runId, run.workflow.name])).toEqual([
            [second.runId, "Mend it better"],
          ]);
          // The first run is not on the page any more, and its receipt is still there.
          expect(yield* server.receipt({ runId })).toMatchObject({ runId, asked: goal });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("pauses when its folder cannot be prepared, and tries again with the new command", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const broken = { prepareCommand: "false", copyFiles: [] };
          yield* server.saveProjectSetup({ projectId, setup: broken });
          const { workId } = yield* createWork(server);
          const { runId } = yield* server.startRun({ workId, seen: 1 });
          const paused = yield* watchUntil(server, workId, runStateIs("paused"));
          expect(paused.runs[0]?.pause).toEqual({
            stepId: null,
            why: "prepareFailed",
            text: "The command that prepares the folder failed.",
            output: "false: it did not work",
            exitCode: null,
            actions: ["continue", "end"],
          });
          expect(yield* place.runner.orders).toEqual([]);

          yield* server.saveProjectSetup({ projectId, setup });
          yield* server.continueRun({ runId, redo: false, note: "" });
          yield* watchUntil(server, workId, nowHas("The next step starts"));
          expect(yield* place.runner.orders).toMatchObject([{ order: "start", input: { runId } }]);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("can be ended before the runner has it, and another one can start", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const broken = { prepareCommand: "false", copyFiles: [] };
          yield* server.saveProjectSetup({ projectId, setup: broken });
          const { workId } = yield* createWork(server);
          const { runId } = yield* server.startRun({ workId, seen: 1 });
          yield* watchUntil(server, workId, runStateIs("paused"));
          yield* server.endRun({ runId });
          yield* server.endRun({ runId });
          yield* watchUntil(server, workId, runStateIs("ended"));
          expect(yield* place.runner.orders).toEqual([]);
          expect((yield* server.receipt({ runId })).notProved).toEqual([
            "“Mend the login” did not run.",
            "“Review the change” did not run.",
            "“Login tests” did not run.",
            "“Your decision” did not run.",
          ]);
          expect((yield* server.runAgain({ workId, seen: 1, number: 2 })).runId).not.toBe(runId);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("hands stop, continue and end to the runner, and only when they make sense", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* startWork(server);
          const stop = server.stopStep({ runId, stepId: "build" });
          const goOn = server.continueRun({ runId, redo: true, note: "Use UTC" });
          expect((yield* Effect.flip(stop)).reason).toBe("notNow");
          expect((yield* Effect.flip(goOn)).reason).toBe("notNow");
          yield* place.runner.push(runId, started("build"));
          yield* watchUntil(server, workId, nowHas("Codex is working"));
          yield* stop;
          const why = { why: "youStopped", text: "You stopped it." } as const;
          yield* place.runner.push(runId, { type: "paused", stepId: "build", ...why });
          yield* watchUntil(server, workId, runStateIs("paused"));
          yield* goOn;
          yield* server.endRun({ runId });
          const orders = (yield* place.runner.orders).slice(1);
          expect(orders).toEqual([
            { order: "stopStep", input: { runId, stepId: "build" } },
            { order: "continueRun", input: { runId, redo: true, note: "Use UTC" } },
            { order: "endRun", input: runId },
          ]);
        }),
      );
    }).pipe(Effect.scoped),
  );
});

describe("answers", () => {
  it.live("are refused when they do not fit or nobody waits for them", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* startWork(server);
          const words = {
            requestId: "words",
            stepId: "build",
            chatId: "chat-build",
            title: "UTC?",
          };
          yield* pushAll(place, runId, [started("build"), { type: "agentAsked", ...words }, asks]);
          yield* watchUntil(server, workId, nowHas("2 things wait for you"));
          const reasonOf = (
            requestId: string,
            answer: Parameters<Handlers["answer"]>[0]["answer"],
          ) =>
            Effect.map(
              Effect.flip(server.answer({ runId, requestId, answer })),
              ({ reason }) => reason,
            );
          expect(yield* reasonOf("request-2", { kind: "choose", index: 2 })).toBe("wrongInput");
          expect(yield* reasonOf("request-2", { kind: "allow" })).toBe("wrongInput");
          expect(yield* reasonOf("words", { kind: "choose", index: 0 })).toBe("wrongInput");
          expect(yield* reasonOf("gone", { kind: "allow" })).toBe("notNow");
          expect(yield* place.runner.orders).toHaveLength(1);
        }),
      );
    }).pipe(Effect.scoped),
  );
});
