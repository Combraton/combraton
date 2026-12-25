// What our screens know about a normal chat, read from the app.
import { scopeProjectRef } from "@combraton-base/client-runtime/environment";
import { isScratchProject } from "@combraton-base/client-runtime/state/projects";
import type { EnvironmentId, ProjectId, ScopedThreadRef } from "@combraton-base/contracts";
import { draftOfChat } from "@combraton/web";
import type { PlainChat } from "@combraton/web/plain-chat";
import { useAtomValue } from "@effect/atom-react";

import { useProject, useThreadShell } from "../state/entities";
import { serverEnvironment } from "../state/server";
import { useAgentOf } from "./agents";
import { useWorkRows } from "./allWork";
import { chatState } from "./chatState";

// The app keeps the chats that belong to no project in a project of its own.
function useIsQuickChat(environmentId: EnvironmentId, projectId: ProjectId | null): boolean {
  const project = useProject(projectId === null ? null : scopeProjectRef(environmentId, projectId));
  const config = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  return (
    project !== null && config !== null && isScratchProject(project, config.scratchWorkspaceRoot)
  );
}

/** A chat as a drawing sees it, and whether that may be old. `null` while the app has no such chat. */
export function usePlainChat(threadRef: ScopedThreadRef): {
  readonly chat: PlainChat;
  readonly connectionLost: boolean;
} | null {
  const { environmentId, threadId: chatId } = threadRef;
  const thread = useThreadShell(threadRef);
  const agent = useAgentOf(environmentId, thread?.providerInstanceId ?? "");
  const draftWorkId = draftOfChat(useWorkRows(environmentId), chatId);
  const isQuick = useIsQuickChat(environmentId, thread?.projectId ?? null);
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
    inProject: !isQuick,
    ownFolder: thread.worktreePath !== null,
    draftWorkId,
  };
  return { chat, connectionLost };
}
