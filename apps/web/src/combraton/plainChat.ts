// What our screens know about a normal chat, read from the app.
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { draftOfChat } from "@combraton/web";
import type { PlainChat } from "@combraton/web/plain-chat";

import { useThreadShell } from "../state/entities";
import { useAgentOf } from "./agents";
import { useWorkRows } from "./allWork";
import { chatState } from "./chatState";

/** A chat as a drawing sees it, and whether that may be old. `null` while the app has no such chat. */
export function usePlainChat(threadRef: ScopedThreadRef): {
  readonly chat: PlainChat;
  readonly connectionLost: boolean;
} | null {
  const { environmentId, threadId: chatId } = threadRef;
  const thread = useThreadShell(threadRef);
  const agent = useAgentOf(environmentId, thread?.providerInstanceId ?? "");
  const draftWorkId = draftOfChat(useWorkRows(environmentId), chatId);
  if (thread === null) return null;
  const { state, connectionLost } = chatState(thread);
  const chat: PlainChat = {
    chatId,
    projectId: thread.projectId,
    title: thread.title,
    agent: agent ?? "unknown",
    state,
    startedAt: thread.createdAt,
    answered: thread.latestRun?.status === "completed",
    ownFolder: thread.worktreePath !== null,
    draftWorkId,
  };
  return { chat, connectionLost };
}
