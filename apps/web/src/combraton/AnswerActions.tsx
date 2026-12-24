import type { ScopedThreadRef } from "@combraton-base/contracts";
import { saveToMemory } from "@combraton/web";
import { BookmarkPlusIcon } from "lucide-react";
import { lazy, Suspense, useRef, useState } from "react";

import { Button } from "../components/ui/button";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { captureAssistantTextSelection } from "../lib/assistantTextSelection";
import { useThreadShell } from "../state/entities";
import { CombratonScreens } from "./host";

// Most answers are never saved, so the chat does not wait for this code.
const SaveNote = lazy(() =>
  import("@combraton/web/save-note").then((module) => ({ default: module.SaveNote })),
);

/** What the person has marked in this answer, or "". Marked text in another place is not meant. */
function markedIn(messageId: string): string {
  const selection = window.getSelection();
  const marked = captureAssistantTextSelection(document.body, selection);
  if (marked?.source.dataset.assistantCitationSource !== messageId) return "";
  return selection?.toString().trim() ?? "";
}

function SaveAnswer({
  threadRef,
  text,
  onClose,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly text: string;
  readonly onClose: () => void;
}) {
  const projectId = useThreadShell(threadRef)?.projectId;
  if (!projectId) return null;
  return (
    <CombratonScreens environmentId={threadRef.environmentId}>
      <SaveNote projectId={projectId} chatId={threadRef.threadId} text={text} onClose={onClose} />
    </CombratonScreens>
  );
}

/** "Save to memory" under an agent's answer: the marked part of it, or else the whole answer. */
export function AnswerActions({
  threadRef,
  messageId,
  text,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly messageId: string;
  /** The whole answer, as the agent wrote it. */
  readonly text: string;
}) {
  const [saving, setSaving] = useState<string | null>(null);
  // Some browsers take the mark away with the press, before the click.
  const marked = useRef("");
  if (text.trim() === "") return null;
  return (
    <>
      <SharedTooltipTrigger
        render={
          <Button
            type="button"
            size="xs"
            variant="ghost-muted"
            aria-label={saveToMemory}
            onPointerDown={() => {
              marked.current = markedIn(messageId);
            }}
            onClick={() => {
              setSaving(marked.current || markedIn(messageId) || text.trim());
              marked.current = "";
            }}
          />
        }
        label={saveToMemory}
      >
        <BookmarkPlusIcon className="size-3" />
      </SharedTooltipTrigger>
      {saving === null ? null : (
        <Suspense fallback={null}>
          <SaveAnswer threadRef={threadRef} text={saving} onClose={() => setSaving(null)} />
        </Suspense>
      )}
    </>
  );
}
