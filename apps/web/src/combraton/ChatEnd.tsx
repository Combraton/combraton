// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
// The card under the last answer of a normal chat: what is done, and what can come next.
import { scopeProjectRef } from "@combraton-base/client-runtime/environment";
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { ChatDone } from "@combraton/web/chat-done";
import { useAtomValue } from "@effect/atom-react";

import { useProject, useThreadShell } from "../state/entities";
import { chatGitStatusAtom, vcsEnvironment } from "../state/vcs";
import { CombratonScreens } from "./host";
import { usePlainChat } from "./plainChat";

function OutsideGit({
  environmentId,
  cwd,
}: Pick<ScopedThreadRef, "environmentId"> & { readonly cwd: string }) {
  const status = vcsEnvironment.status({ environmentId, input: { cwd } });
  if (useAtomValue(chatGitStatusAtom(status))?.isRepo !== false) return null;
  return (
    <p className="mt-2 text-sm text-muted-foreground">
      The files that an answer changes are not listed here, because this folder has no git.
    </p>
  );
}

// Asks about git only where nobody has counted the files.
function NoList({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const { environmentId } = threadRef;
  const thread = useThreadShell(threadRef);
  const project = useProject(thread && scopeProjectRef(environmentId, thread.projectId));
  const cwd = thread?.worktreePath ?? project?.workspaceRoot;
  return cwd === undefined ? null : <OutsideGit {...{ environmentId, cwd }} />;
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
          {now.chat.files === null ? <NoList threadRef={threadRef} /> : null}
          <ChatDone chat={now.chat} />
        </div>
      </div>
    </CombratonScreens>
  );
}
