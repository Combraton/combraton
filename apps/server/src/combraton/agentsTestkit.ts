// What the slot tests of the added agents share.
import type { AgentId } from "@combraton/drawing";
import { type StartStep, StepRunner } from "@combraton/runner";
import { Chats } from "@combraton/server";
import { ThreadId } from "@combraton-base/contracts";
import type * as ProviderAdapter from "@combraton-base/provider-core/server/ProviderAdapter";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { NodeServices } from "@effect/platform-node/NodeServices";

import { describeSlot, slotBriefs } from "../../../../combraton/runner/test/slot-suite.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { doStep, makeRunFolder, step } from "./stepRunnerTestkit.ts";

type Adapter = ProviderAdapter.ProviderAdapter["Service"];

/** Watches adapters, and tells which chat the latest turn of any of them belongs to. */
export const watchChats = () => {
  let chat: ThreadId | undefined;
  const watch = (adapter: Adapter): Adapter => ({
    ...adapter,
    openSession: (input) =>
      adapter.openSession(input).pipe(
        Effect.map((session) => ({
          ...session,
          startTurn: (turn) => {
            chat = turn.threadId;
            return session.startTurn(turn);
          },
        })),
      ),
  });
  const chatId = () => {
    if (chat === undefined) throw new Error("No turn has started.");
    return chat;
  };
  return { watch, chatId };
};

const asAgent = <E, R>(agent: AgentId, layer: Layer.Layer<StepRunner, E, R>) =>
  Layer.effect(
    StepRunner,
    Effect.map(StepRunner, (runner) =>
      StepRunner.of({
        ...runner,
        startStep: Effect.fn("describeAgentSlot.startStep")((input: StartStep) =>
          runner.startStep({ ...input, agent }),
        ),
      }),
    ),
  ).pipe(Layer.provide(layer));

/** Runs the slot suite with every step given to `agent`. */
export const describeAgentSlot = <E>(
  name: string,
  agent: AgentId,
  layer: Layer.Layer<StepRunner, E, NodeServices>,
) =>
  describeSlot({
    name,
    layer: asAgent(agent, layer),
    makeRepository: makeRunFolder,
  });

/**
 * Does a step, copies its chat, and lets `agent` do another step in the copy. Says how the copy was
 * made, and whether the person reads that it came as a text.
 */
export const goOnInCopy = Effect.fnUntraced(function* (agent: AgentId, first = agent) {
  const runner = yield* StepRunner;
  const { handle } = yield* doStep(
    step(yield* makeRunFolder, { agent: first, brief: slotBriefs.writes }),
  );
  const folder = yield* makeRunFolder;
  const key = "run-2/review/1";
  const { chatId } = yield* runner.branchFrom(yield* runner.savePoint(handle), folder, key);
  const review = { agent, chatId, kind: "review", files: "reads" } as const;
  const { end } = yield* doStep(step(folder, { ...review, key, brief: slotBriefs.approves }));
  const threads = yield* ThreadManagement.ThreadManagementService;
  const { contextTransfers } = yield* threads.getThreadRecords(ThreadId.make(chatId), [
    "contextTransfers",
  ]);
  const copied = contextTransfers.find(({ type }) => type === "fork");
  const cameAsText = yield* (yield* Chats).cameAsText(chatId);
  return { end, how: copied?.resolution?.strategy, cameAsText };
});
