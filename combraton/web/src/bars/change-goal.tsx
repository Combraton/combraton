// "Change the goal": the start of a workflow again, with the old goal in the message box.
import type { WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import type { Edits } from "../edit/drawing-store.ts";
import { isUnsaved } from "../edit/saving-words.ts";
import { type OldDraft, useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";

/** What a new goal needs of this draft, or `null` where the goal is not typed for an agent that draws. */
export function oldDraftOf(work: WorkView): OldDraft | null {
  const { workId, projectId, title, goal, origin, version, drawnBy } = work;
  const isOver = work.state !== "draft" || work.runs.length > 0 || drawnBy?.isDrawing;
  if (isOver || origin.kind !== "agent" || work.startedFromChat || goal.trim() === "") return null;
  const agent = drawnBy?.agent ?? origin.agent;
  const from = { kind: "agent", agent, model: drawnBy?.model ?? null } as const;
  return { workId, projectId, title, goal, seen: version, from };
}

/** The button. Where somebody changed the drawing by hand, it asks first. */
export function ChangeGoal({ work, edits }: { readonly work: WorkView; readonly edits: Edits }) {
  const { changeGoal } = useHost();
  const [asking, setAsking] = useState(false);
  const old = oldDraftOf(work);
  if (old === null) return null;
  // Work from before the app kept this says nothing about it. Then it is better to ask.
  const mayHoldMore = work.changedByHand !== false || isUnsaved(edits);
  return (
    <>
      <Button size="small" onClick={() => (mayHoldMore ? setAsking(true) : changeGoal(old))}>
        Change the goal
      </Button>
      {asking ? (
        <Dialog title="Change the goal?" onClose={() => setAsking(false)}>
          <p className="text-sm">
            An agent draws anew for the new goal. Your changes to the drawing stay in the archive.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={() => setAsking(false)}>Cancel</Button>
            <Button look="main" onClick={() => changeGoal(old)}>
              Change the goal
            </Button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
