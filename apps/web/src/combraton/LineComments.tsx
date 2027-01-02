// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
// The changes of a step with the app's own comments on lines. They wait in the message box of its chat.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { type EnvironmentId, type ScopedThreadRef, ThreadId } from "@combraton-base/contracts";
import { showSigns } from "@combraton/drawing";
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
import { isOfStep, sectionOf, useStepMessage } from "./stepMessage";
import { useLineCommenting } from "./useLineCommenting";

// How it works, and where the comments are, because the message box is in another tab.
function Head({
  count,
  hasLines,
  onChat,
}: {
  readonly count: number;
  readonly hasLines: boolean;
  readonly onChat: () => void;
}) {
  const words = count === 1 ? "1 comment waits" : `${count} comments wait`;
  return (
    <div className="flex shrink-0 flex-col gap-1.5 text-xs">
      {hasLines ? (
        <p className="text-muted-foreground">
          Click a line, or press Enter on it, to comment. Comments are sent together.
        </p>
      ) : null}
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

// All that wait for this step there, also one that was pasted.
const useWaiting = (threadRef: ScopedThreadRef, step: string) =>
  useComposerDraftStore(
    (store) =>
      store.getComposerDraft(threadRef)?.reviewComments.filter((comment) => isOfStep(comment, step))
        .length ?? 0,
  );

// The files whose difference has no lines to comment on: a picture, or what Git gave instead.
const Unreadable = ({
  drawn,
  files,
  renderPicture,
}: Pick<LineCommentsProps, "files" | "renderPicture"> & {
  readonly drawn: ReturnType<typeof useDrawn>;
}): ReactNode =>
  files.map((file, at) =>
    drawn[at]?.isRaw && file.patch !== null ? (
      <Patch key={file.path} patch={file.patch} />
    ) : (
      renderPicture?.(file, files)
    ),
  );

function Commentable({
  threadRef,
  step,
  files,
  canSend,
  renderOpen,
  renderPicture,
  onChat,
  children,
}: Omit<LineCommentsProps, "chatId"> & { readonly threadRef: ScopedThreadRef }) {
  const { environmentId, threadId } = threadRef;
  const section = { sectionId: sectionOf(step, threadId), sectionTitle: "Changes of this step" };
  const known = `${environmentId} ${step}`;
  const count = useWaiting(threadRef, step);
  const addReviewComment = useComposerDraftStore((store) => store.addReviewComment);
  const drawn = useDrawn(canSend ? files : []);
  const shown = drawn.flatMap(({ lines }) => lines);
  const { viewer, inSight, onScroll, go } = useInSight(shown.map(({ fileKey }) => fileKey));
  const keys = useRef<HTMLDivElement>(null);
  const { scale, box } = useLetterScale();
  const all = useLineCommenting({ step: known, ...section, files: shown, viewer, keys, scale });
  const hasLines = shown.length > 0;
  return (
    <>
      <span ref={box} aria-hidden className="invisible absolute size-4" />
      <FileList files={hasLines ? drawn : []} {...{ inSight, renderOpen }} onGo={go} />
      {canSend && (hasLines || count + all.left.length > 0) ? (
        <Head {...{ count, hasLines, onChat }} />
      ) : null}
      <LeftComments
        step={known}
        {...{ comments: all.left, typing: all.typing }}
        onAdd={canSend ? (comment) => addReviewComment(threadRef, comment) : null}
      />
      {hasLines ? (
        <ChangeView
          key={scale}
          {...{ environmentId, files: shown, commenting: all, viewer, keys, inSight, onScroll }}
          {...section}
          codeViewKey={step}
          composerDraftTarget={threadRef}
          howOf={(path) => files.find((file) => showSigns(file.path) === path)?.how ?? "changed"}
        />
      ) : (
        children
      )}
      {hasLines ? <Unreadable {...{ drawn, files, renderPicture }} /> : null}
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
  useStepMessage(threadRef, canSend ? props.step : null);
  return (
    <Commentable key={props.step} threadRef={threadRef} canSend={canSend && isThere} {...props} />
  );
}
