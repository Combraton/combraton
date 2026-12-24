import { type ChatNow, Chats } from "@combraton/server";
import { ThreadId } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { agentOfInstance } from "./stepAgents.ts";
import { cannot, chatOf, savedFilesOf, turnsOf } from "./stepChats.ts";
import { saidIn } from "./stepEnd.ts";

const look = Effect.fn("chats.look")(function* (chatId: string) {
  const chat = yield* chatOf(chatId);
  const last = (yield* turnsOf(chatId)).findLast(({ status }) => status === "completed");
  // Asking for the saved files waits until they are, which a chat at work never says of itself.
  const isWorking = chat.activeRunId !== null || (chat.runningSubagentCount ?? 0) > 0;
  const saved = last && !isWorking ? yield* savedFilesOf(chatId, [last]) : [];
  const now: ChatNow = {
    agent: agentOfInstance(chat.providerInstanceId),
    said: last === undefined ? "" : (yield* saidIn(last)).trim(),
    isWorking,
    isInProject: chat.worktreePath === null,
    lastTurn: { folder: chat.worktreePath ?? "", ref: saved.at(-1)?.ref ?? "" },
  };
  return now;
});

const cameAsText = Effect.fn("chats.cameAsText")(function* (chatId: string) {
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

/** Tells our server about the normal chats of the app. */
export const layerChats = Layer.effect(
  Chats,
  Effect.gen(function* () {
    const context = yield* Effect.context<ThreadManagement.ThreadManagementService>();
    const here = Effect.provideContext(context);
    return Chats.of({ look: flow(look, here), cameAsText: flow(cameAsText, here) });
  }),
);
