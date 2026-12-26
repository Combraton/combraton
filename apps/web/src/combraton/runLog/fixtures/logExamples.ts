// Made up chats for the tests of the log of all steps.
import {
  MessageId,
  type OrchestrationV2ProjectedTurnItem,
  type OrchestrationV2TurnItem,
  ThreadId,
  TurnItemId,
} from "@combraton-base/contracts";
import type { LogChat, LogLine } from "@combraton/web";
import * as DateTime from "effect/DateTime";

import type { LoadedChat } from "../logRows";

const begin = Date.parse("2026-12-24T10:00:00.000Z");
/** A moment, in seconds after the start of the run. */
export const second = (count: number) => new Date(begin + count * 1000).toISOString();

/** A chat of the step with the same name. */
export const chat = (stepId: string, from = 0): LogChat => ({
  stepId,
  name: stepId,
  chatId: `chat-${stepId}`,
  from: second(from),
  isWorking: false,
});

type What<Item extends OrchestrationV2TurnItem = OrchestrationV2TurnItem> =
  Item extends OrchestrationV2TurnItem ? Pick<Item, "type"> & Partial<Item> : never;

/** One line of a chat, at `at` seconds, which took two. */
export function item(chatId: string, at: number, what: What): OrchestrationV2ProjectedTurnItem {
  const id = TurnItemId.make(`${chatId} ${at}`);
  const threadId = ThreadId.make(chatId);
  const [startedAt, completedAt] = [at, at + 2].map((count) => DateTime.makeUnsafe(second(count)));
  const base = {
    runId: null,
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    id,
    threadId,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: at,
    status: "completed",
    title: null,
    startedAt,
    completedAt,
    updatedAt: completedAt,
  };
  // The fields that a test gives make it whole.
  const made = { ...base, ...what } as OrchestrationV2TurnItem;
  return {
    position: at,
    visibility: "local",
    sourceThreadId: threadId,
    sourceItemId: id,
    item: made,
  };
}

/** An agent says something. */
export const says = (chatId: string, at: number, text: string) =>
  item(chatId, at, {
    type: "assistant_message",
    messageId: MessageId.make(`${chatId} says ${at}`),
    text,
    streaming: false,
  });

/** A message to the agent: of the person, or its brief from the app. */
export const told = (chatId: string, at: number, text: string, by: "person" | "app") =>
  item(chatId, at, {
    type: "user_message",
    messageId: MessageId.make(`${chatId} told ${at}`),
    text,
    attachments: [],
    inputIntent: "turn_start",
    createdBy: by === "person" ? "user" : "system",
    creationSource: by === "person" ? "web" : "server",
  } as What);

/** An agent runs a command. */
export const runs = (chatId: string, at: number, input: string, exitCode = 0) =>
  item(chatId, at, { type: "command_execution", input, output: "printed", exitCode });

/** An agent searches the files. */
export const searches = (chatId: string, at: number) =>
  item(chatId, at, { type: "file_search", pattern: `word ${at}`, results: [] });

/** An agent asks the memory of the project. */
export const asked = (chatId: string, at: number, question: string, change: object = {}) =>
  item(chatId, at, {
    type: "dynamic_tool",
    toolName: "combraton.memory_ask",
    input: { question },
    output: [{ type: "text", text: JSON.stringify({ known: "1. Decision: Use Postgres only." }) }],
    ...change,
  } as What);

/** A chat that is there with all of its lines. */
export const loaded = (
  one: LogChat,
  items: LoadedChat["items"],
  change: Partial<LoadedChat> = {},
): LoadedChat => ({ chat: one, items, state: "there", earlier: null, folder: null, ...change });

/** A line of the run itself. */
export const ownLine = (key: string, at: number, is: LogLine["is"] = "other"): LogLine => ({
  key,
  at: second(at),
  words: key,
  is,
  isCut: false,
  node: key,
});
