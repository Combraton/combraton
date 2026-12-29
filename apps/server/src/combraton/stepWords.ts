// What the person wrote in the chat of a step. It counts more than the goal, so nothing else may get in.
import type { PersonSaid } from "@combraton/runner";
import type { SaidInChat } from "@combraton/server";
import {
  isCompactionCommandMessage,
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2Run,
  type OrchestrationV2RuntimeRequest,
  type OrchestrationV2TurnItem,
  type OrchestrationV2UserInputQuestion,
  ThreadId,
} from "@combraton-base/contracts";
import { isAttachmentOnlyBootstrapPrompt } from "@combraton-base/shared/composerContextReferences";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { cannot } from "./stepChats.ts";

/**
 * Whether it came with a chat from another computer or program. The server wrote it down, and it belongs
 * to no turn here. Nobody can tell who typed it, whatever name stands on it.
 */
const isImported = ({ creationSource, runId }: OrchestrationV2ConversationMessage) =>
  creationSource === "server" && runId === null;

/**
 * Whether the person wrote it. The app itself notes who sends a message. "provider" is a text that the
 * program of an agent calls the person's, "mcp" came through a tool, and a timer sends in their name.
 * A guest has words of their own, also when the person lets them through.
 */
export const isByPerson = (message: OrchestrationV2ConversationMessage) =>
  message.createdBy === "user" &&
  !isImported(message) &&
  message.creationSource !== "provider" &&
  message.creationSource !== "mcp" &&
  message.scheduledTaskId === undefined &&
  message.context?.guest === undefined &&
  !isCompactionCommandMessage(message);

/**
 * Whether the person took it out of the queue again before the agent read it. One that joined the turn
 * at work was in the queue too for a moment, but now belongs to that turn.
 */
export const isTakenBack = (
  { id, runId }: OrchestrationV2ConversationMessage,
  turns: readonly OrchestrationV2Run[],
) =>
  turns.some(
    (turn) =>
      turn.id === runId &&
      turn.userMessageId === id &&
      turn.status === "cancelled" &&
      turn.startedAt === null,
  );

const isAnswerToAgent = ({ id }: OrchestrationV2ConversationMessage) =>
  id.startsWith("async-answer:");

const isAnswer = Schema.is(Schema.Union([Schema.String, Schema.Array(Schema.String)]));

const answerTo = ({ id, question, options }: OrchestrationV2UserInputQuestion, all: object) => {
  const given: unknown = new Map(Object.entries(all)).get(id);
  if (!isAnswer(given)) return [];
  const chosen = typeof given === "string" ? [given] : given;
  // The page sends the value of a choice, and the person read its label.
  const labels = chosen.map((one) => options.find(({ value }) => value === one)?.label ?? one);
  return [{ text: labels.join(", ").trim(), asked: question }];
};

/** The text of a message. For one that is only a picture the app writes a sentence of its own. */
const typedIn = ({ text }: OrchestrationV2ConversationMessage) =>
  isAttachmentOnlyBootstrapPrompt(text.trim()) ? null : text.trim() || null;

/** The message that answers a question holds the agent's words too, so the answers are read apart. */
const wordsIn = (
  message: OrchestrationV2ConversationMessage,
  requests: readonly OrchestrationV2RuntimeRequest[],
  items: readonly OrchestrationV2TurnItem[],
): readonly PersonSaid[] => {
  const { id } = message;
  if (!isAnswerToAgent(message)) return [{ text: typedIn(message) ?? "" }];
  const request = requests.find((one) => id === `async-answer:${one.id}`);
  const answers = request?.answers;
  if (answers === undefined) return [];
  return items.flatMap((item) =>
    item.type === "user_input_request" && item.requestId === request?.id
      ? item.questions.flatMap((question) => answerTo(question, answers))
      : [],
  );
};

/** What the person wrote in a chat between the start and the end of these turns, oldest first. */
export const personSaidIn = Effect.fn("stepRunner.personSaidIn")(function* (
  first: OrchestrationV2Run,
  last: OrchestrationV2Run,
) {
  const { messages, runs, runtimeRequests, turnItems } =
    yield* (yield* ThreadManagement.ThreadManagementService)
      .getThreadRecords(first.threadId, ["messages", "runs", "runtimeRequests", "turnItems"], {
        messageRoles: ["user"],
        turnItemTypes: ["user_input_request"],
      })
      .pipe(Effect.mapError(cannot("What the person wrote to the agent could not be read.")));
  const from = DateTime.toEpochMillis(first.requestedAt);
  const until = last.completedAt === null ? Infinity : DateTime.toEpochMillis(last.completedAt);
  return messages
    .map((message) => ({ message, at: DateTime.toEpochMillis(message.createdAt) }))
    .filter(({ message, at }) => from <= at && at <= until && isByPerson(message))
    .filter(({ message }) => !isTakenBack(message, runs))
    .toSorted((a, b) => a.at - b.at)
    .flatMap(({ message }) => wordsIn(message, runtimeRequests, turnItems))
    .filter(({ text }) => text !== "");
});

/** What the person answered in the chat to a request of its agent. Empty when nobody knows it. */
export const answerInChat = Effect.fn("stepRunner.answerInChat")(function* (
  chatId: string,
  requestId: string,
) {
  const { messages, runtimeRequests, turnItems } =
    yield* (yield* ThreadManagement.ThreadManagementService)
      .getThreadRecords(ThreadId.make(chatId), ["messages", "runtimeRequests", "turnItems"], {
        messageRoles: ["user"],
        turnItemTypes: ["user_input_request"],
      })
      .pipe(Effect.mapError(cannot("What the person wrote to the agent could not be read.")));
  return messages
    .filter((message) => message.id === `async-answer:${requestId}` && isByPerson(message))
    .flatMap((message) => wordsIn(message, runtimeRequests, turnItems))
    .map(({ text }) => text)
    .join(", ");
});

const isRolledBack = (
  { runId }: OrchestrationV2ConversationMessage,
  turns: readonly OrchestrationV2Run[],
) => turns.some(({ id, status }) => id === runId && status === "rolled_back");

/**
 * All that the person wrote in a chat. Only the time is told where the text does not say it all: of a
 * question of the agent, a message that is only a picture, and one that the person rolled back.
 */
export const personSaidInChat = Effect.fn("stepRunner.personSaidInChat")(function* (
  chatId: string,
) {
  const { messages, runs, runtimeRequests } =
    yield* (yield* ThreadManagement.ThreadManagementService)
      .getThreadRecords(ThreadId.make(chatId), ["messages", "runs", "runtimeRequests"], {
        messageRoles: ["user"],
      })
      .pipe(Effect.mapError(cannot("What the person wrote to the agent could not be read.")));
  const written = messages
    .filter((one) => isByPerson(one) && !isTakenBack(one, runs) && !isAnswerToAgent(one))
    .map((one) => {
      const files = one.attachments.map(({ name }) => name);
      return isRolledBack(one, runs)
        ? { at: one.createdAt, text: null }
        : {
            at: one.createdAt,
            text: typedIn(one),
            ...(files.length === 0 ? {} : { files }),
          };
    });
  const asked = runtimeRequests.filter(({ kind }) => kind === "user_input");
  return [...written, ...asked.map(({ createdAt }) => ({ at: createdAt, text: null }))].map(
    ({ at, ...one }): SaidInChat => ({ ...one, at: DateTime.formatIso(at) }),
  );
});
