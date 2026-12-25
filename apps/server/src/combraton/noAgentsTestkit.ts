import { layerNoMemory, RunnerError } from "@combraton/runner";
import { layerFakeStepRunner } from "@combraton/runner/testing";
import { type ChatNow, Chats, ReadyAgents } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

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
    messageOf: Effect.fn("Chats.messageOf")((key) => Effect.succeed(key)),
    cameAsText: Effect.fnUntraced(function* () {
      return yield* no;
    }),
  });

/** What our server needs from the app, for tests in which no agent is ready and there is no chat. */
export const layerNoAgents = Layer.mergeAll(
  Layer.succeed(ReadyAgents, {
    list: Effect.succeed([]),
    offers: Effect.fn("ReadyAgents.offers")(() => Effect.succeed(true)),
    modelsOf: Effect.fn("ReadyAgents.modelsOf")(() =>
      Effect.succeed({ models: [], isWhole: false }),
    ),
    isOfAnother: Effect.fn("ReadyAgents.isOfAnother")(() => Effect.succeed(false)),
  }),
  layerChatsOf(new Map()),
  layerFakeStepRunner(() => Effect.succeed({})),
  layerNoMemory,
);
