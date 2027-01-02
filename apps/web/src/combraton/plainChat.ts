// What our screens know about a normal chat, read from the app.
import { scopeProjectRef, scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { isScratchProject } from "@combraton-base/client-runtime/state/projects";
import {
  turnChanges,
  turnHasChanges,
} from "@combraton-base/client-runtime/state/thread-repositories";
import {
  type EnvironmentId,
  type ProjectId,
  type ScopedThreadRef,
  ThreadId,
} from "@combraton-base/contracts";
import { chatInWork } from "@combraton/web";
import type { PlainChat } from "@combraton/web/plain-chat";
import { useAtomValue } from "@effect/atom-react";

import { useProject, useThreadCheckpointSummaries, useThreadShell } from "../state/entities";
import { serverEnvironment } from "../state/server";
import { useAgentOf } from "./agents";
import { useWorkRows } from "./allWork";
import { chatState } from "./chatState";

/** Whether a chat belongs to no project. The app keeps those in a project of its own. */
export function useIsQuickChat(environmentId: EnvironmentId, projectId: ProjectId | null): boolean {
  const project = useProject(projectId === null ? null : scopeProjectRef(environmentId, projectId));
  const config = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  return (
    project !== null && config !== null && isScratchProject(project, config.scratchWorkspaceRoot)
  );
}

/**
 * Another word each time the person wrote in the chat that a work began with, or took a turn of it
 * back, and empty while the app does not know the chat. It hears of all this from the server.
 */
export function useNewsOfChat(environmentId: EnvironmentId, workId: string): string {
  const chatId = useWorkRows(environmentId).find((row) => row.workId === workId)?.startedFromChat;
  const chat = useThreadShell(chatId ? scopeThreadRef(environmentId, ThreadId.make(chatId)) : null);
  return chat === null ? "" : `${chat.latestUserMessageAt} ${chat.latestRun?.runId}`;
}

/**
 * How many files the last turn of a chat changed. `null` when the app has not counted them: a folder
 * without git has no count, which is not the same as none.
 */
function useLastCount(threadRef: ScopedThreadRef): number | null {
  const runId = useThreadShell(threadRef)?.latestRun?.runId;
  const turn = useThreadCheckpointSummaries(threadRef).find((one) => one.runId === runId);
  if (turn === undefined || (turn.status !== "ready" && !turnHasChanges(turn))) return null;
  return turnChanges(turn).totals.count;
}

/**
 * A chat as a drawing sees it, whether that may be old, and the step when it is the chat of one.
 * `null` while the app has no such chat.
 */
export function usePlainChat(threadRef: ScopedThreadRef): {
  readonly chat: PlainChat;
  readonly connectionLost: boolean;
  readonly step: ReturnType<typeof chatInWork>["step"];
} | null {
  const { environmentId, threadId: chatId } = threadRef;
  const thread = useThreadShell(threadRef);
  const agent = useAgentOf(environmentId, thread?.providerInstanceId ?? "");
  const { step, ...inWork } = chatInWork(useWorkRows(environmentId), chatId);
  const files = useLastCount(threadRef);
  const isQuick = useIsQuickChat(environmentId, thread?.projectId ?? null);
  if (thread === null) return null;
  const { state, connectionLost } = chatState(thread);
  const { latestRun } = thread;
  const chat: PlainChat = {
    chatId,
    projectId: thread.projectId,
    title: thread.title,
    agent: agent ?? "unknown",
    state,
    createdAt: thread.createdAt,
    turn: latestRun && { startedAt: latestRun.startedAt, endedAt: latestRun.completedAt },
    askedAt: thread.latestUserMessageAt,
    files,
    answered: latestRun?.status === "completed",
    inProject: !isQuick,
    ownFolder: thread.worktreePath !== null,
    ...inWork,
  };
  return { chat, connectionLost, step };
}
