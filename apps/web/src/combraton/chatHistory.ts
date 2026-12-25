// The part of a step's chat that is loaded, and how the rest is loaded, as the chat itself does it.
import {
  shouldShowLoadEarlierControl,
  type ThreadHistoryMeta,
} from "@combraton-base/client-runtime/state/threads";
import type { ThreadId } from "@combraton-base/contracts";

import type { MessagesTimelineHistoryControls } from "../components/chat/MessagesTimeline";

/** Whether every line of the chat is loaded, so that "nothing" can be said about all of it. */
export const isWhole = (history: ThreadHistoryMeta): boolean =>
  !shouldShowLoadEarlierControl(history) && (history.gaps?.length ?? 0) === 0;

/** What to ask the server for, to see more of a chat. */
export interface EarlierInput {
  readonly threadId: ThreadId;
  readonly throughEntryId?: string;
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
  if (isWhole(history)) return undefined;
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
