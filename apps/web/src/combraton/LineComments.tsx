// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
// The changes of a step with the app's own comments on lines. They wait in the message box of its chat.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { type EnvironmentId, type ScopedThreadRef, ThreadId } from "@combraton-base/contracts";
import type { LineCommentsProps } from "@combraton/web";
import { type ReactNode, useRef } from "react";

import { Button } from "../components/ui/button";
import { useComposerDraftStore } from "../composerDraftStore";
import { useQuietThreadShellSelector } from "../state/entities";
import { ChangeView } from "./ChangeView";
import { useDrawn, useInSight } from "./drawnFiles";
import { FileList } from "./FileList";
import { LeftComments } from "./LeftComments";
import { useLetterScale } from "./letterScale";
import Patch from "./Patch";
import { useLineCommenting } from "./useLineCommenting";

// How it works, and where the comments are, because the message box is in another tab.
function Head({ count, onChat }: { readonly count: number; readonly onChat: () => void }) {
  const words = count === 1 ? "1 comment waits" : `${count} comments wait`;
  return (
    <div className="flex shrink-0 flex-col gap-1.5 text-xs">
      <p className="text-muted-foreground">
        Click a line, or press Enter on it, to comment. Comments are sent together.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <p role="status">{count === 0 ? "" : `${words} in your message.`}</p>
        {count === 0 ? null : (
          <Button size="xs" variant="outline" onClick={onChat}>
            Go to the message
          </Button>
        )}
      </div>
    </div>
  );
}

const useWaiting = (threadRef: ScopedThreadRef, sectionId: string) =>
  useComposerDraftStore(
    (store) =>
      store
        .getComposerDraft(threadRef)
        ?.reviewComments.filter((comment) => comment.sectionId === sectionId).length ?? 0,
  );

function Commentable({
  threadRef,
  files,
  canSend,
  onChat,
  children,
}: Omit<LineCommentsProps, "chatId"> & { readonly threadRef: ScopedThreadRef }) {
  const { environmentId, threadId } = threadRef;
  const section = { sectionId: `changes:${threadId}`, sectionTitle: "Changes of this step" };
  const chat = `${environmentId} ${threadId}`;
  const count = useWaiting(threadRef, section.sectionId);
  const addReviewComment = useComposerDraftStore((store) => store.addReviewComment);
  const drawn = useDrawn(canSend ? files : []);
  const shown = drawn.flatMap(({ lines }) => lines);
  const { viewer, inSight, onScroll, go } = useInSight(shown.map(({ fileKey }) => fileKey));
  const keys = useRef<HTMLDivElement>(null);
  const { scale, box } = useLetterScale();
  const all = useLineCommenting({ chat, ...section, files: shown, viewer, keys, scale });
  const left = (
    <LeftComments
      chat={chat}
      drafts={all.left}
      onAdd={canSend ? (comment) => addReviewComment(threadRef, comment) : null}
    />
  );
  if (shown.length === 0) return [left, children];
  return (
    <>
      <span ref={box} aria-hidden className="invisible absolute size-4" />
      {drawn.length > 1 ? <FileList files={drawn} inSight={inSight} onGo={go} /> : null}
      <Head count={count} onChat={onChat} />
      {left}
      <ChangeView
        key={scale}
        {...{ environmentId, files: shown, commenting: all, viewer, keys, inSight, onScroll }}
        {...section}
        codeViewKey={threadId}
        composerDraftTarget={threadRef}
        howOf={(path) => files.find((file) => file.path === path)?.how ?? "changed"}
      />
      {drawn.map(({ path, patch, isRaw }): ReactNode =>
        isRaw && patch !== null ? <Patch key={path} patch={patch} /> : null,
      )}
    </>
  );
}

/** The differences of these files. A click on a line, or Enter, opens a field for a comment on it. */
export default function LineComments({
  environmentId,
  chatId,
  canSend,
  ...props
}: LineCommentsProps & { readonly environmentId: EnvironmentId }) {
  const threadRef = scopeThreadRef(environmentId, ThreadId.make(chatId));
  const isThere = useQuietThreadShellSelector(threadRef, (shell) => shell !== null);
  return <Commentable key={chatId} threadRef={threadRef} canSend={canSend && isThere} {...props} />;
}
