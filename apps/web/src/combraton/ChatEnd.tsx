// The card under the last answer of a normal chat: what is done, and what can come next.
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { ChatDone } from "@combraton/web/chat-done";

import { useThreadShell } from "../state/entities";
import { CombratonScreens } from "./host";
import { usePlainChat } from "./plainChat";

/** Nothing for the chat of a step or of another agent, and nothing while its own agent is at work. */
export function ChatEnd({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const now = usePlainChat(threadRef);
  const lineage = useThreadShell(threadRef)?.lineage;
  if (now === null || now.step !== null || now.chat.state !== "done" || !now.chat.answered)
    return null;
  if (lineage?.relationshipToParent === "subagent" || lineage?.sideChat === true) return null;
  return (
    <CombratonScreens environmentId={threadRef.environmentId}>
      <div className="messages-timeline-row-frame">
        <div className="chat-content-lane pb-2">
          <ChatDone chat={now.chat} />
        </div>
      </div>
    </CombratonScreens>
  );
}
