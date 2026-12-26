// The cards under the last answer of a normal chat: which files it changed, what is done, and what
// can come next.
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { ChatDone } from "@combraton/web/chat-done";
import { FilesCard } from "@combraton/web/files-card";
import { lazy, Suspense } from "react";

import { useThreadShell } from "../state/entities";
import { CombratonScreens } from "./host";
import { changedFiles, useLastTurn, usePlainChat } from "./plainChat";

// The diff brings a lot of code, and it is needed only for a file that is opened.
const TurnFile = lazy(() => import("./TurnFile"));

// It reads the same turn as the card "Done", so both always name the same number.
function Files({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const turn = useLastTurn(threadRef);
  if (turn === null) return null;
  const { turnCount, changes } = turn;
  return (
    <FilesCard changed={changedFiles(changes)}>
      {(path) => (
        <Suspense fallback={null}>
          <TurnFile {...{ threadRef, turnCount, path }} />
        </Suspense>
      )}
    </FilesCard>
  );
}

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
          <Files key={now.chat.turn?.startedAt} threadRef={threadRef} />
          <ChatDone chat={now.chat} />
        </div>
      </div>
    </CombratonScreens>
  );
}
