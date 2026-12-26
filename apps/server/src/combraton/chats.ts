import {
  ORCHESTRATION_V2_HANDOFF_BLOCKING_RUN_STATUSES,
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2Run,
  ThreadId,
} from "@combraton-base/contracts";
import type { RunnerError } from "@combraton/runner";
import { type ChatNow, Chats } from "@combraton/server";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { agentOfInstance } from "./agents.ts";
import { doingIn } from "./chatDoing.ts";
import { cannot, chatOf, namesOf, turnsOf } from "./stepChats.ts";
import { saidIn } from "./stepEnd.ts";
import { personSaidInChat } from "./stepWords.ts";

const open: ReadonlySet<string> = new Set(ORCHESTRATION_V2_HANDOFF_BLOCKING_RUN_STATUSES);

/** In a deleted chat nothing goes on. In one that cannot be read, anything can. */
const yesWhenUnknown = (error: RunnerError) =>
  error.why === "notFound"
    ? Effect.succeed(false)
    : Effect.logWarning("A chat could not be read", error).pipe(Effect.as(true));

/** Our own messages, and those with which the app lets an agent go on, such as after a restart. */
const isByTheApp = ({ createdBy, creationSource }: OrchestrationV2ConversationMessage) =>
  createdBy !== "user" && (creationSource === "server" || creationSource === "provider");

/** Whether anybody but the app itself wrote in this chat. Yes when nobody can tell. */
export const personWroteIn = Effect.fn("combraton.chats.personWrote")(function* (chatId: string) {
  yield* chatOf(chatId);
  const { messages } = yield* (yield* ThreadManagement.ThreadManagementService)
    .getThreadRecords(ThreadId.make(chatId), ["messages"], { messageRoles: ["user"] })
    .pipe(Effect.mapError(cannot("The messages of a chat could not be read.")));
  return messages.some((message) => !isByTheApp(message));
}, Effect.catch(yesWhenUnknown));

/** What the agent said last. A turn without words, such as one that made the chat shorter, is passed. */
const lastWordsIn = Effect.fnUntraced(function* (turns: readonly OrchestrationV2Run[]) {
  for (const turn of turns.toReversed()) {
    const said = (yield* saidIn(turn)).trim();
    if (said !== "") return said;
  }
  return "";
});

const look = Effect.fn("combraton.chats.look")(function* (chatId: string) {
  const chat = yield* chatOf(chatId);
  const done = (yield* turnsOf(chatId)).filter(({ status }) => status === "completed");
  const last = done.at(-1);
  const now: ChatNow = {
    agent: agentOfInstance(chat.providerInstanceId),
    said: yield* lastWordsIn(done),
    isInProject: chat.worktreePath === null,
    point: last === undefined ? { chatId } : { chatId, turn: last.id },
  };
  return now;
});

const cameAsText = Effect.fn("combraton.chats.cameAsText")(function* (chatId: string) {
  const { contextTransfers } = yield* (yield* ThreadManagement.ThreadManagementService)
    .getThreadRecords(ThreadId.make(chatId), ["contextTransfers"])
    .pipe(Effect.mapError(cannot("The way this chat was copied could not be read.")));
  // The chat may itself have been copied since, so only the way into it counts.
  const copied = contextTransfers.find(
    ({ type, targetThreadId }) => type === "fork" && targetThreadId === chatId,
  );
  const how = copied?.resolution?.strategy;
  return how !== undefined && how !== "native_fork";
});

/** Tells our server what goes on in the chats of the app, and what is in them. */
export const layerChats = Layer.effect(
  Chats,
  Effect.gen(function* () {
    const threads = yield* ThreadManagement.ThreadManagementService;
    const digest = yield* Digest.Digest;
    const here = Effect.provideService(ThreadManagement.ThreadManagementService, threads);
    return Chats.of({
      personWrote: flow(personWroteIn, here),
      isAtWork: Effect.fn("combraton.chats.isAtWork")(
        function* (chatId) {
          yield* chatOf(chatId);
          return (yield* turnsOf(chatId)).some(({ status }) => open.has(status));
        },
        Effect.catch(yesWhenUnknown),
        Effect.provideService(ThreadManagement.ThreadManagementService, threads),
      ),
      personSaid: flow(personSaidInChat, here),
      look: flow(look, here),
      nameOf: Effect.fn("combraton.chats.nameOf")(
        function* (chatId) {
          return (yield* chatOf(chatId)).title;
        },
        Effect.catchIf(
          ({ why }) => why === "notFound",
          () => Effect.succeed(null),
        ),
        Effect.provideService(ThreadManagement.ThreadManagementService, threads),
      ),
      messageOf: Effect.fn("combraton.chats.messageOf")(
        function* (key) {
          return (yield* namesOf(key)).messageId;
        },
        Effect.provideService(Digest.Digest, digest),
      ),
      cameAsText: flow(cameAsText, here),
      doing: flow(
        doingIn,
        Stream.provideService(ThreadManagement.ThreadManagementService, threads),
      ),
    });
  }),
);
