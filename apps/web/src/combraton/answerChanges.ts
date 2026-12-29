// What each answer of a normal chat changed, read from what the app keeps of the chat.
import {
  repositoryFilePath,
  turnChanges,
  type TurnChangesSource,
  turnHasChanges,
} from "@combraton-base/client-runtime/state/thread-repositories";
import type {
  OrchestrationV2ProjectedTurnItem,
  RunId,
  ScopedThreadRef,
} from "@combraton-base/contracts";
import type { AnswerChanges, ChatFiles } from "@combraton/web/chat-files";
import * as DateTime from "effect/DateTime";

import { useThreadCheckpointSummaries, useTimelineVisibleTurnItems } from "../state/entities";

/** What one answer changed. Files of other repositories have the way there in front. */
export function changesOf(
  turn: TurnChangesSource,
): Pick<AnswerChanges, "count" | "added" | "removed" | "files"> {
  const { rootFiles, repositories, totals } = turnChanges(turn);
  const named = (
    { path, additions, deletions }: (typeof rootFiles)[number],
    isElsewhere: boolean,
  ) => ({ path, added: additions, removed: deletions, isElsewhere });
  return {
    count: totals.count,
    added: totals.additions,
    removed: totals.deletions,
    files: [
      ...rootFiles.map((file) => named(file, false)),
      ...repositories.flatMap(({ relativePath, repositoryPath, files }) =>
        files.map(({ path, ...file }) =>
          named({ ...file, path: repositoryFilePath(relativePath ?? repositoryPath, path) }, true),
        ),
      ),
    ],
  };
}

// When the person wrote what an answer answers. Another agent or a timer can have asked too.
function askedTimes(
  items: readonly OrchestrationV2ProjectedTurnItem[],
): ReadonlyMap<RunId, string> {
  const times = new Map<RunId, string>();
  for (const { item } of items) {
    if (item.type !== "user_message" || item.runId === null || times.has(item.runId)) continue;
    if (item.createdBy !== "user" || item.scheduledTaskId !== undefined) continue;
    if (item.startedAt !== null) times.set(item.runId, DateTime.formatIso(item.startedAt));
  }
  return times;
}

/**
 * The folder of a chat, in words, and as the place where a program opens its files. The server knows
 * only the folder of the project by name: `null` for every other one.
 */
export function folderOf({
  projectId,
  worktreePath,
  isQuick,
}: {
  readonly projectId: string;
  readonly worktreePath: string | null;
  readonly isQuick: boolean;
}): Pick<Parameters<typeof ChatFiles>[0], "place" | "note"> {
  if (worktreePath !== null)
    return {
      place: null,
      note: "This chat works in a folder of its own, not in your project folder. Its files do not open from here.",
    };
  if (isQuick)
    return {
      place: null,
      note: "This chat belongs to no project. Its files do not open from here.",
    };
  return {
    place: { kind: "project", projectId },
    note: "These files are in your project folder. There is no copy and nothing to merge.",
  };
}

/** How many files the answer of this run changed. 0 also while nobody knows. */
export function useChangedCount(threadRef: ScopedThreadRef, runId: RunId | null): number {
  const turn = useThreadCheckpointSummaries(threadRef).find((one) => one.runId === runId);
  return turn === undefined ? 0 : turnChanges(turn).totals.count;
}

/** The answers that changed something, the newest first, and the place of each in the chat. */
export function useAnswerChanges(threadRef: ScopedThreadRef) {
  const turns = useThreadCheckpointSummaries(threadRef);
  const items = useTimelineVisibleTurnItems(threadRef);
  const asked = askedTimes(items);
  const changed = turns.filter(turnHasChanges).toReversed();
  const answers = changed.map((turn): AnswerChanges => ({
    answerId: turn.runId,
    askedAt: asked.get(turn.runId) ?? null,
    endedAt: turn.completedAt,
    ...changesOf(turn),
  }));
  const places = new Map<string, number>(
    changed.map((turn) => [turn.runId, turn.checkpointTurnCount]),
  );
  return { answers, places };
}
