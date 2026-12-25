// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
// The changes of a step with the app's own comments on lines. They wait in the message box of its chat.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { type EnvironmentId, ThreadId } from "@combraton-base/contracts";
import type { LineCommentsProps } from "@combraton/web";
import { useMessages } from "gt-react";

import { Button } from "../components/ui/button";
import { AnnotatableCodeView } from "../components/diffs/AnnotatableCodeView";
import { useComposerDraftStore } from "../composerDraftStore";
import { useRenderedAppearance } from "../hooks/useTheme";
import {
  buildFileDiffIdentityKey,
  fnv1a32,
  getRenderablePatch,
  resolveFileDiffPath,
  useDiffThemeName,
} from "../lib/diffRendering";
import { PREFERRED_HIGHLIGHTER } from "../lib/syntaxHighlighting";
import { useQuietThreadShellSelector } from "../state/entities";
import Patch from "./Patch";

const nothing = () => null;

// How it works, and where the comments are, because the message box is in another tab.
function Head({ count, onChat }: { readonly count: number; readonly onChat: () => void }) {
  const words = count === 1 ? "1 comment waits" : `${count} comments wait`;
  return (
    <div className="flex shrink-0 flex-col gap-1.5 text-xs">
      <p className="text-muted-foreground">
        Click a line to comment on it. Comments are sent together.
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

type Drawn = { readonly patch: string; readonly diffs: ReturnType<typeof getRenderablePatch> };

// The files whose lines can be drawn, as the app's own viewer wants them.
const linesOf = (drawn: readonly Drawn[]) =>
  drawn.flatMap(({ patch, diffs }) =>
    diffs?.kind === "files"
      ? diffs.files.map((fileDiff) => ({
          fileDiff,
          filePath: resolveFileDiffPath(fileDiff),
          fileKey: buildFileDiffIdentityKey(fileDiff),
          fileVersion: fnv1a32(patch),
          collapsed: false,
        }))
      : [],
  );

function useLook() {
  const themeType = useRenderedAppearance();
  return {
    theme: useDiffThemeName(themeType),
    themeType,
    preferredHighlighter: PREFERRED_HIGHLIGHTER,
    diffStyle: "unified",
    lineDiffType: "none",
    lineHoverHighlight: "both",
    stickyHeaders: true,
  } as const;
}

/** The differences of these files. A click on a line opens a field for a comment on it. */
export default function LineComments({
  environmentId,
  chatId,
  files,
  onChat,
  children,
}: LineCommentsProps & { readonly environmentId: EnvironmentId }) {
  const threadRef = scopeThreadRef(environmentId, ThreadId.make(chatId));
  const isThere = useQuietThreadShellSelector(threadRef, (shell) => shell !== null);
  const sectionId = `changes:${chatId}`;
  const count = useComposerDraftStore(
    (store) =>
      store
        .getComposerDraft(threadRef)
        ?.reviewComments.filter((comment) => comment.sectionId === sectionId).length ?? 0,
  );
  const messages = useMessages();
  const options = useLook();
  if (!isThere) return children;
  const drawn = files.map(({ patch }) => ({
    patch,
    diffs: getRenderablePatch(patch, "combraton-patch", undefined, messages),
  }));
  return (
    <>
      <Head count={count} onChat={onChat} />
      <AnnotatableCodeView
        environmentId={environmentId}
        codeViewKey={chatId}
        className="min-h-80 flex-1 overflow-auto rounded-lg border"
        files={linesOf(drawn)}
        pendingFiles={[]}
        sectionId={sectionId}
        sectionTitle="Changes of this step"
        composerDraftTarget={threadRef}
        commentOnLineClick
        options={options}
        renderHeaderFilenameSuffix={nothing}
        renderHeaderPrefix={nothing}
        onFileCollapsedChange={nothing}
      />
      {drawn.map(({ patch, diffs }, index) =>
        diffs?.kind === "raw" ? <Patch key={files[index]?.path} patch={patch} /> : null,
      )}
    </>
  );
}
