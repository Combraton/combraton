// The card under the last answer of a normal chat: what is done, and what can come next.
import {
  turnChanges,
  turnHasChanges,
} from "@combraton-base/client-runtime/state/thread-repositories";
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { workOfChat } from "@combraton/web";
import { ChatDone } from "@combraton/web/chat-done";

import { useThreadCheckpointSummaries, useThreadShell } from "../state/entities";
import { useWorkRows } from "./allWork";
import { CombratonScreens } from "./host";
import { usePlainChat } from "./plainChat";

// Only what the app has counted. A folder without git has no count, which is not the same as none.
function useFilesOfLastTurn(threadRef: ScopedThreadRef): number | null {
  const runId = useThreadShell(threadRef)?.latestRun?.runId;
  const turn = useThreadCheckpointSummaries(threadRef).find((one) => one.runId === runId);
  if (turn === undefined) return null;
  return turn.status === "ready" || turnHasChanges(turn) ? turnChanges(turn).totals.count : null;
}

/** Nothing for the chat of a step or of another agent, and nothing while its own agent is at work. */
export function ChatEnd({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const { environmentId, threadId } = threadRef;
  const now = usePlainChat(threadRef);
  const rows = useWorkRows(environmentId);
  const lineage = useThreadShell(threadRef)?.lineage;
  const files = useFilesOfLastTurn(threadRef);
  if (now === null || now.chat.state !== "done" || !now.chat.answered) return null;
  if (lineage?.relationshipToParent === "subagent" || lineage?.sideChat === true) return null;
  const isOfStep =
    workOfChat(rows, threadId) !== null ||
    rows.some(({ heldChatIds }) => heldChatIds.includes(threadId));
  // The drawing that began with this chat and did not run yet leaves it a normal one.
  if (isOfStep && now.chat.draftWorkId === null) return null;
  return (
    <CombratonScreens environmentId={environmentId}>
      <div className="messages-timeline-row-frame">
        <div className="chat-content-lane pb-2">
          <ChatDone chat={now.chat} files={files} />
        </div>
      </div>
    </CombratonScreens>
  );
}
