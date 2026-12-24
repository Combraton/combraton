import {
  ORCHESTRATION_V2_HANDOFF_BLOCKING_RUN_STATUSES,
  type OrchestrationV2ConversationMessage,
  ThreadId,
} from "@combraton-base/contracts";
import type { RunnerError } from "@combraton/runner";
import { Chats } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { cannot, chatOf, turnsOf } from "./stepChats.ts";

const open: ReadonlySet<string> = new Set(ORCHESTRATION_V2_HANDOFF_BLOCKING_RUN_STATUSES);

/** In a deleted chat nothing goes on. In one that cannot be read, anything can. */
const yesWhenUnknown = (error: RunnerError) =>
  error.why === "notFound"
    ? Effect.succeed(false)
    : Effect.logWarning("A chat could not be read", error).pipe(Effect.as(true));

/** Our own messages, and those with which the app lets an agent go on, such as after a restart. */
const isByTheApp = ({ createdBy, creationSource }: OrchestrationV2ConversationMessage) =>
  createdBy !== "user" && (creationSource === "server" || creationSource === "provider");

/** Tells our server what goes on in the chats of the app. */
export const layerChats = Layer.effect(
  Chats,
  Effect.gen(function* () {
    const threads = yield* ThreadManagement.ThreadManagementService;
    return Chats.of({
      personWrote: Effect.fn("combraton.chats.personWrote")(
        function* (chatId) {
          yield* chatOf(chatId);
          const { messages } = yield* threads
            .getThreadRecords(ThreadId.make(chatId), ["messages"], { messageRoles: ["user"] })
            .pipe(Effect.mapError(cannot("The messages of a chat could not be read.")));
          return messages.some((message) => !isByTheApp(message));
        },
        Effect.catch(yesWhenUnknown),
        Effect.provideService(ThreadManagement.ThreadManagementService, threads),
      ),
      isAtWork: Effect.fn("combraton.chats.isAtWork")(
        function* (chatId) {
          yield* chatOf(chatId);
          return (yield* turnsOf(chatId)).some(({ status }) => open.has(status));
        },
        Effect.catch(yesWhenUnknown),
        Effect.provideService(ThreadManagement.ThreadManagementService, threads),
      ),
    });
  }),
);
