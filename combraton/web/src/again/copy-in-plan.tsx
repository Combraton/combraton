// What the Plan of a copy says beside the new goal: the old one, the steps that were written for it, the
// answers that were taken over, and where the copy comes from.
import { keysHidden } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { CopyIcon, TriangleAlertIcon } from "lucide-react";

import type { Drawing } from "../edit/drawing-store.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { counted } from "../receipt/words.ts";
import { useCopied } from "./copied.tsx";
import { hasOldGoal, takenOverWords } from "./old-words.ts";

/** What the goal of this draft is called: "The new goal" in a copy that has another one. */
export function useGoalTitle(work: WorkView): string {
  const { old } = useCopied();
  const isDraft = work.state === "draft" && work.runs.length === 0;
  return isDraft && old !== null && !hasOldGoal(work, old) ? "The new goal" : "Goal";
}

function OldSteps() {
  const { words, unread, open } = useCopied();
  const [first] = unread;
  if (first === undefined) return null;
  const isAll = new Set(words.map(({ stepId }) => stepId)).size === unread.length;
  const left = `${counted(unread.length, "step")} ${unread.length === 1 ? "is" : "are"}`;
  return (
    <div className="mt-1.5 flex gap-2.5 rounded-xl border border-warning bg-warning-surface px-3.5 py-3 text-[0.8125rem]">
      <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm font-semibold">
          {isAll ? "The steps were written for the old goal" : `${left} still to be read`}
        </p>
        <p className="text-soft">Read them, and change what does not fit the new goal.</p>
        <div className="mt-1 flex flex-wrap gap-2">
          {/* THE PLACE FOR "ASK THE CHAT TO CHANGE THEM". It leads to the chat of the whole workflow with
              words in the box that are not sent, by the same way in as "Ask about it". The sentence above
              then says "Read them, or ask the chat to change them." */}
          <Button onClick={() => open(first)}>
            {unread.length === 1 ? "Read it" : "Read them one by one"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Stands under the new goal. */
export function OldGoal({ work }: { readonly work: WorkView }) {
  const { old } = useCopied();
  const isNew = useGoalTitle(work) !== "Goal";
  if (old === null || !isNew) return null;
  return (
    <>
      <p className="line-clamp-4 text-[0.8125rem] wrap-anywhere text-muted-foreground">
        {old.origin.kind === "chat"
          ? "The old work began in a chat, and its goal was what you said there."
          : `The old goal was: “${keysHidden(old.goal)}”`}
      </p>
      <OldSteps />
    </>
  );
}

/** Stands beside "Your answers". */
export function TakenOverAnswers({ drawing }: { readonly drawing: Drawing }) {
  const { old } = useCopied();
  const words = old && takenOverWords(drawing, old);
  return words ? <p className="text-[0.8125rem] text-muted-foreground">{words}</p> : null;
}

/** Names the work that this one was copied from, and leads there. */
export function CopiedFrom() {
  const { oldId, old, isGone } = useCopied();
  const { openWork } = useHost();
  if (oldId === null || (old === null && !isGone)) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b py-3.25 text-[0.8125rem] text-muted-foreground">
      <CopyIcon aria-hidden className="size-3.5 shrink-0" />
      <p className="min-w-0 flex-1 wrap-anywhere">
        {old === null
          ? "Copied from other work that cannot be shown now"
          : `Copied from “${keysHidden(old.title)}”`}
      </p>
      {old === null ? null : (
        <Button size="small" onClick={() => openWork(oldId)}>
          Go there
        </Button>
      )}
    </div>
  );
}
