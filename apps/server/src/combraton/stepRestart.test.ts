// A restart of the app while an agent works: the app cuts its turn off, and goes on with it by itself.
import { StepRunner } from "@combraton/runner";
import { ThreadId } from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as Recovery from "../orchestration-v2/ProviderRuntimeRecoveryService.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { turnsOf, waitForTurn } from "./stepChats.ts";
import { doStep, step, withTurns } from "./stepRunnerTestkit.ts";

/** Cuts off the agent of a chat, as soon as the app has saved that it is at work. */
const restartApp = Effect.fnUntraced(function* (chatId: string) {
  const { streamStoredEventsFrom } = yield* Orchestrator.OrchestratorV2;
  yield* streamStoredEventsFrom({
    threadId: ThreadId.make(chatId),
    afterSequence: 0,
    eventType: "provider-turn.updated",
  }).pipe(Stream.runHead);
  yield* (yield* Recovery.ProviderRuntimeRecoveryService).recover;
});

describe("a restart of the app", () => {
  it.live("ends a step whose agent did nothing yet, and starts no agent without its brief", () =>
    withTurns(
      (handBack) => [
        () => Effect.never,
        ({ chatId }) =>
          handBack(chatId, { notes: [], result: "Built it" }).pipe(Effect.as({ said: "Done." })),
      ],
      Effect.fnUntraced(function* (folder, texts) {
        const runner = yield* StepRunner;
        const handle = yield* runner.startStep(step(folder));
        yield* restartApp(handle.chatId);
        const end = yield* runner.waitForStep(handle);
        expect(end).toMatchObject({ outcome: "failed", why: "restarted", changedFiles: [] });

        // To go on sends the brief again, and that is the next thing any agent hears.
        const again = step(folder, { key: "run-1/build/2", chatId: handle.chatId });
        expect((yield* doStep(again)).end).toMatchObject({ outcome: "done", result: "Built it" });
        expect(texts).toHaveLength(2);
        expect(texts[1]).toContain("Build it");
      }),
    ),
  );

  it.live("does not take a cut off turn for the end when the next one began meanwhile", () =>
    withTurns(
      () => [() => Effect.never, () => Effect.succeed({ said: "I went on." })],
      Effect.fnUntraced(function* (folder) {
        const { chatId } = yield* (yield* StepRunner).startStep(step(folder));
        yield* restartApp(chatId);
        const [cut] = yield* turnsOf(chatId);
        if (cut === undefined) return yield* Effect.die("no turn");
        const threads = yield* ThreadManagement.ThreadManagementService;
        // The first look of the app comes at the wrong moment, as it did on a busy computer.
        let looks = 0;
        const late = ThreadManagement.ThreadManagementService.of({
          ...threads,
          waitForThread: (input) =>
            looks++ === 0
              ? Effect.succeed({ threadId: cut.threadId, run: cut, timedOut: false })
              : threads.waitForThread(input),
        });
        const last = yield* waitForTurn(cut).pipe(
          Effect.provideService(ThreadManagement.ThreadManagementService, late),
        );
        expect(cut.status).toBe("cancelled");
        expect(last).toMatchObject({ status: "completed", restartContinuationOfRunId: cut.id });
      }),
    ),
  );
});
