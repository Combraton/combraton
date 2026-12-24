import {
  ORCHESTRATION_V2_HANDOFF_BLOCKING_RUN_STATUSES,
  ThreadId,
} from "@combraton-base/contracts";
import { type ChatNow, Chats } from "@combraton/server";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { agentOfInstance } from "./stepAgents.ts";
import { cannot, chatOf, turnsOf } from "./stepChats.ts";
import { saidIn } from "./stepEnd.ts";

const open: ReadonlySet<string> = new Set(ORCHESTRATION_V2_HANDOFF_BLOCKING_RUN_STATUSES);

const look = Effect.fn("combraton.chats.look")(function* (chatId: string) {
  const chat = yield* chatOf(chatId);
  const last = (yield* turnsOf(chatId)).findLast(({ status }) => status === "completed");
  const now: ChatNow = {
    agent: agentOfInstance(chat.providerInstanceId),
    said: last === undefined ? "" : (yield* saidIn(last)).trim(),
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

/** Tells our server which chats of the app are at work, and what is in them. */
export const layerChats = Layer.effect(
  Chats,
  Effect.gen(function* () {
    const threads = yield* ThreadManagement.ThreadManagementService;
    const here = Effect.provideService(ThreadManagement.ThreadManagementService, threads);
    return Chats.of({
      isAtWork: Effect.fn("combraton.chats.isAtWork")(
        function* (chatId) {
          yield* chatOf(chatId);
          return (yield* turnsOf(chatId)).some(({ status }) => open.has(status));
        },
        Effect.catch((error) =>
          error.why === "notFound"
            ? Effect.succeed(false)
            : Effect.logWarning("A chat could not be read", error).pipe(Effect.as(true)),
        ),
        Effect.provideService(ThreadManagement.ThreadManagementService, threads),
      ),
      look: flow(look, here),
      cameAsText: flow(cameAsText, here),
    });
  }),
);
