// Who writes in the chat about a workflow: the person, and no agent for them.
import { OrchestratorMcpFailure, type ThreadId } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";

import { isWorkflowChat } from "./workflowChatIds.ts";

/**
 * Refuses what an agent wants to do to a chat about a workflow, or to a timer that writes there. Any
 * other chat passes, and a timer without a chat.
 */
export const refuseWorkflowChat = (
  threadId: ThreadId | null | undefined,
): Effect.Effect<void, OrchestratorMcpFailure> =>
  threadId && isWorkflowChat(threadId)
    ? Effect.fail(
        new OrchestratorMcpFailure({
          code: "invalid_request",
          message: "Only the person writes in the chat about a workflow.",
        }),
      )
    : Effect.void;
