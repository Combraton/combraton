// The chats of the app, as a test says that they are.
import { RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { type ChatEntry, Chats, type NewWorkflowChat, WorkflowChats } from "../src/index.ts";
import type { TestAgents, TestPlace } from "./testkit.ts";

const gone = new RunnerError({ why: "notFound", message: "This chat was deleted." });

/** What a test sees and says of the chats about whole workflows. */
export interface FakeTalk {
  /** The chats that were begun, and what was written into them later, the first one first. */
  readonly begun: NewWorkflowChat[];
  readonly written: Parameters<WorkflowChats["Service"]["write"]>[0][];
  /** Nothing can be written into a chat now. */
  isClosed: boolean;
  /** What is in any chat, by its id. */
  readonly entries: Map<string, readonly ChatEntry[]>;
}

/** No such chat yet. */
export const makeTalk = (): FakeTalk => ({
  begun: [],
  written: [],
  isClosed: false,
  entries: new Map(),
});

const layerWorkflowChats = ({ talk, chatNames }: TestAgents) =>
  Layer.succeed(WorkflowChats, {
    idOf: (key) => `workflow-chat:${key}`,
    begin: (chat) =>
      Effect.sync(() => {
        talk.begun.push(chat);
        chatNames.set(chat.chatId, chat.title);
      }),
    write: (message) =>
      Effect.suspend(() =>
        talk.isClosed ? Effect.fail(gone) : Effect.sync(() => void talk.written.push(message)),
      ),
    has: ({ chatId, questionId }) =>
      Effect.sync(() =>
        [...talk.begun, ...talk.written].some(
          (one) => one.chatId === chatId && one.questionId === questionId,
        ),
      ),
    entriesOf: (chatId) =>
      Effect.suspend(() => {
        const entries = talk.entries.get(chatId);
        return entries ? Effect.succeed(entries) : Effect.fail(gone);
      }),
  });

/** Answers from these sets, which a test changes while the server is open. */
export const layerChats = (
  agents: TestAgents,
  chats: TestPlace["chats"],
  asText: TestPlace["asText"],
) => {
  const { chatsAtWork, chatsWithPerson, chatNames, personSaid } = agents;
  const layerOfApp = Layer.succeed(Chats, {
    isAtWork: (chatId) => Effect.sync(() => chatsAtWork.has(chatId)),
    personWrote: (chatId) => Effect.sync(() => chatsWithPerson.has(chatId)),
    personSaid: (chatId) =>
      Effect.suspend(() => {
        const said = personSaid.get(chatId);
        return said === null ? Effect.fail(gone) : Effect.succeed(said ?? []);
      }),
    look: (chatId) =>
      Effect.suspend(() => {
        const chat = chats.get(chatId);
        return chat ? Effect.succeed(chat) : Effect.fail(gone);
      }),
    nameOf: (chatId) => Effect.sync(() => chatNames.get(chatId) ?? null),
    messageOf: (key) => Effect.succeed(`message of ${key}`),
    cameAsText: (chatId) => Effect.sync(() => asText.has(chatId)),
    doing: (chatId) => Stream.suspend(() => agents.doing(chatId)),
  });
  return Layer.merge(layerOfApp, layerWorkflowChats(agents));
};
