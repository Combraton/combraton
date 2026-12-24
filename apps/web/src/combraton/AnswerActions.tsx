import { scopeProjectRef } from "@combraton-base/client-runtime/environment";
import { isScratchProject } from "@combraton-base/client-runtime/state/projects";
import type { ProjectId, ScopedThreadRef } from "@combraton-base/contracts";
import { saveToMemory } from "@combraton/web";
import { useAtomValue } from "@effect/atom-react";
import { BookmarkPlusIcon } from "lucide-react";
import { lazy, Suspense, useRef, useState } from "react";

import { Button } from "../components/ui/button";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { captureAssistantTextSelection } from "../lib/assistantTextSelection";
import { useProject, useQuietThreadShellSelector } from "../state/entities";
import { serverEnvironment } from "../state/server";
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

/** The project of a chat. `null` for a chat without one, which has no memory. */
function useProjectWithMemory(threadRef: ScopedThreadRef): ProjectId | null {
  const { environmentId } = threadRef;
  const projectId = useQuietThreadShellSelector(threadRef, (shell) => shell?.projectId ?? null);
  const project = useProject(projectId === null ? null : scopeProjectRef(environmentId, projectId));
  const config = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  if (project === null || config === null) return null;
  return isScratchProject(project, config.scratchWorkspaceRoot) ? null : projectId;
}

function SaveAnswer({
  threadRef,
  projectId,
  text,
  onClose,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly projectId: ProjectId;
  readonly text: string;
  readonly onClose: () => void;
}) {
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
  const projectId = useProjectWithMemory(threadRef);
  const [saving, setSaving] = useState<string | null>(null);
  // Some browsers take the mark away with the press, before the click.
  const marked = useRef("");
  if (projectId === null || text.trim() === "") return null;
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
          <SaveAnswer
            threadRef={threadRef}
            projectId={projectId}
            text={saving}
            onClose={() => setSaving(null)}
          />
        </Suspense>
      )}
    </>
  );
}
