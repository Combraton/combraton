// "2 files changed" under an answer. It opens the changed files of the chat beside it.
import { scopedThreadKey } from "@combraton-base/client-runtime/environment";
import type { RunId, ScopedThreadRef } from "@combraton-base/contracts";
import { many } from "@combraton/web/file-words";
import { FileIcon } from "lucide-react";
import { use } from "react";

import { Button } from "../components/ui/button";
import { useChangedCount } from "./answerChanges";
import { openFiles } from "./besideChat";
import { StepWorkContext } from "./StepWork";

/**
 * Nothing under an answer that changed no file, or of which nobody knows. The files of a step stand
 * in the panel of its run.
 */
export function AnswerFiles({
  threadRef,
  runId,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly runId: RunId | null;
}) {
  const count = useChangedCount(threadRef, runId);
  const isOfStep = use(StepWorkContext);
  if (count === 0 || runId === null || isOfStep) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="mt-2.5 mb-1"
      onClick={() => openFiles(scopedThreadKey(threadRef), runId)}
    >
      <FileIcon aria-hidden />
      {many(count, "file")} changed
    </Button>
  );
}
