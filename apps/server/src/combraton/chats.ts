import { ORCHESTRATION_V2_HANDOFF_BLOCKING_RUN_STATUSES } from "@combraton-base/contracts";
import { Chats } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { chatOf, turnsOf } from "./stepChats.ts";

const open: ReadonlySet<string> = new Set(ORCHESTRATION_V2_HANDOFF_BLOCKING_RUN_STATUSES);

/** Tells our server which chats of the app are at work. */
export const layerChats = Layer.effect(
  Chats,
  Effect.gen(function* () {
    const threads = yield* ThreadManagement.ThreadManagementService;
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
    });
  }),
);
