// The chats of the app, as a test says that they are.
import { RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Chats } from "../src/index.ts";
import type { TestAgents, TestPlace } from "./testkit.ts";

/** Answers from these sets, which a test changes while the server is open. */
export const layerChats = (
  { chatsAtWork, chatsWithPerson, saidOutside }: TestAgents,
  chats: TestPlace["chats"],
  asText: TestPlace["asText"],
) =>
  Layer.succeed(Chats, {
    isAtWork: (chatId) => Effect.sync(() => chatsAtWork.has(chatId)),
    personWrote: (chatId) => Effect.sync(() => chatsWithPerson.has(chatId)),
    saidOutside: (chatId) => Effect.sync(() => saidOutside.get(chatId) ?? []),
    look: (chatId) => {
      const gone = new RunnerError({ why: "notFound", message: "This chat was deleted." });
      return Effect.suspend(() => {
        const chat = chats.get(chatId);
        return chat ? Effect.succeed(chat) : Effect.fail(gone);
      });
    },
    cameAsText: (chatId) => Effect.sync(() => asText.has(chatId)),
  });
