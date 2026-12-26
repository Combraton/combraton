// The part of a step's chat that is loaded, and how the rest is loaded, as the chat itself does it.
import {
  shouldShowLoadEarlierControl,
  type ThreadHistoryMeta,
} from "@combraton-base/client-runtime/state/threads";
import type { OrchestrationV2ProjectedTurnItem, ThreadId } from "@combraton-base/contracts";

import type { MessagesTimelineHistoryControls } from "../components/chat/MessagesTimeline";

const hasAllTurns = (history: ThreadHistoryMeta): boolean =>
  !shouldShowLoadEarlierControl(history) && (history.gaps?.length ?? 0) === 0;

/** Where the server holds back what a long turn did: the line that stands for it, and how many are missing. */
export const heldBackIn = (items: readonly OrchestrationV2ProjectedTurnItem[]) =>
  items.flatMap(({ item, sourceItemId }) =>
    // The line itself is one of those that the server has counted.
    item.deferredWork
      ? [{ workAnchorId: sourceItemId, count: item.deferredWork.itemCount - 1 }]
      : [],
  );

/** Whether every line of the chat is loaded, so that "nothing" can be said about all of it. */
export const isWhole = (
  history: ThreadHistoryMeta,
  items: readonly OrchestrationV2ProjectedTurnItem[],
): boolean => hasAllTurns(history) && heldBackIn(items).length === 0;

/** What to ask the server for, to see more of a chat. */
export interface EarlierInput {
  readonly threadId: ThreadId;
  readonly throughEntryId?: string;
  /** With `workAnchorId`: one page, and not all of them. */
  readonly detach?: boolean;
  readonly runId?: Exclude<
    Parameters<MessagesTimelineHistoryControls["onLoadEarlier"]>[1],
    undefined
  >;
  readonly gapSeamItemId?: string;
  /** The line behind which the server holds back what a long turn did. */
  readonly workAnchorId?: string;
}

/** What the timeline needs to offer the rest of a chat. `undefined` when there is no rest. */
export function historyControlsOf(
  history: ThreadHistoryMeta,
  threadId: ThreadId,
  load: (input: EarlierInput) => unknown,
): MessagesTimelineHistoryControls | undefined {
  if (hasAllTurns(history)) return undefined;
  return {
    hasMoreHistory: history.hasMoreHistory,
    loading: history.loading,
    error: history.error,
    ...(history.gaps ? { gaps: history.gaps } : {}),
    onLoadEarlier: (throughEntryId, runId) => {
      void load({
        threadId,
        ...(throughEntryId === undefined ? {} : { throughEntryId, detach: true }),
        ...(runId === undefined ? {} : { runId }),
      });
    },
    onLoadGap: async (gapSeamItemId) => load({ threadId, gapSeamItemId }),
  };
}
