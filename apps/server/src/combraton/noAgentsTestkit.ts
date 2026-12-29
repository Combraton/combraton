import { calls } from "@combraton/drawing/views";
import { layerNoMemory, RunnerError } from "@combraton/runner";
import { layerFakeStepRunner } from "@combraton/runner/testing";
import {
  type ChatNow,
  Chats,
  CombratonServer,
  Programs,
  ReadyAgents,
  RunBranches,
  WorkflowChats,
} from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { layerTurnedClock, makeTurnedClock } from "./clockTestkit.ts";

const no = Effect.succeed(false);

/**
 * The chats that a test makes up. An agent works in those of `atWork`, no person wrote in any, and
 * each copy of one is a whole one.
 */
export const layerChatsOf = (
  chats: ReadonlyMap<string, ChatNow>,
  atWork: ReadonlySet<string> = new Set(),
) =>
  Layer.succeed(Chats, {
    isAtWork: Effect.fnUntraced(function* (chatId) {
      return yield* Effect.sync(() => atWork.has(chatId));
    }),
    personWrote: Effect.fnUntraced(function* () {
      return yield* no;
    }),
    personSaid: Effect.fn("Chats.personSaid")(() => Effect.succeed([])),
    look: Effect.fnUntraced(function* (chatId) {
      const chat = chats.get(chatId);
      if (chat) return chat;
      return yield* new RunnerError({ why: "notFound", message: "This chat was deleted." });
    }),
    nameOf: Effect.fn("Chats.nameOf")(() => Effect.succeed(null)),
    messageOf: Effect.fn("Chats.messageOf")((key) => Effect.succeed(key)),
    cameAsText: Effect.fnUntraced(function* () {
      return yield* no;
    }),
    doing: () => Stream.never,
  });

// No program of the computer that the test runs on.
const layerNoPrograms = Layer.mock(Programs, {});

// No branch, no pull request and no program either. A test that makes a branch brings its own.
const layerNoWayOut = Layer.merge(Layer.mock(RunBranches, {}), layerNoPrograms);

/** No agent is ready, and nobody knows one model from another. */
export const layerNoneReady = Layer.succeed(ReadyAgents, {
  list: Effect.succeed([]),
  offers: Effect.fn("ReadyAgents.offers")(() => Effect.succeed(true)),
  modelsOf: Effect.fn("ReadyAgents.modelsOf")(() => Effect.succeed({ models: [], isWhole: false })),
  isOfAnother: Effect.fn("ReadyAgents.isOfAnother")(() => Effect.succeed(false)),
  worksWith: Effect.fn("ReadyAgents.worksWith")(() => Effect.succeed(null)),
});

const layerNoWorkflowChats = Layer.mock(WorkflowChats, { idOf: (key) => key });

/** For tests in which nobody opens a program or asks about a workflow. */
export const layerNobodyAsks = Layer.merge(layerNoPrograms, layerNoWorkflowChats);

/** What our server needs from the app, for tests in which no agent is ready and there is no chat. */
export const layerNoAgents = Layer.mergeAll(
  layerNoneReady,
  layerChatsOf(new Map()),
  layerFakeStepRunner(() => Effect.succeed({})),
  layerNoMemory,
  layerNoWorkflowChats,
  layerNoWayOut,
  layerTurnedClock(makeTurnedClock()),
);

const everyCall = Object.fromEntries(
  Object.keys(calls).map((name) => [name, () => Effect.die(`${name} was called`)]),
);

/** Our server for a test that only asks which of its calls something can reach. */
export const layerNoServer = Layer.effect(
  CombratonServer,
  Effect.map(CombratonServer, (server) => ({ ...everyCall, ...server })),
).pipe(Layer.provide(Layer.mock(CombratonServer, {})));
