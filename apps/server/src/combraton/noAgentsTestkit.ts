import { RunnerError } from "@combraton/runner";
import { layerFakeStepRunner } from "@combraton/runner/testing";
import { type ChatNow, Chats } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

// The test has no program that keeps chats, so each copy of one is a whole one.
const copied = Effect.succeed(false);

/** The chats that a test makes up. */
export const layerChatsOf = (chats: ReadonlyMap<string, ChatNow>) =>
  Layer.succeed(Chats, {
    look: Effect.fnUntraced(function* (chatId) {
      const chat = chats.get(chatId);
      if (chat) return chat;
      return yield* new RunnerError({ why: "notFound", message: "This chat was deleted." });
    }),
    cameAsText: Effect.fnUntraced(function* () {
      return yield* copied;
    }),
  });

/** An app without agents and without chats, for tests of something else. */
export const layerNoAgents = Layer.merge(
  layerFakeStepRunner(() => Effect.succeed({})),
  layerChatsOf(new Map()),
);
