import { useState, type ReactNode } from "react";

import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";

function GoalDialog({
  goal,
  summary,
  onClose,
}: {
  readonly goal: ReactNode;
  readonly summary: string;
  readonly onClose: () => void;
}) {
  return (
    <Dialog title="The goal" wide focusTitle={0} onClose={onClose}>
      <div className="flex min-h-0 flex-col gap-3 overflow-auto text-sm wrap-anywhere">
        {typeof goal !== "string" ? (
          goal
        ) : goal.trim() === "" ? null : (
          <p className="whitespace-pre-wrap">{goal}</p>
        )}
        <h3 className="font-semibold">What the drawing does</h3>
        <p className="whitespace-pre-wrap">{summary}</p>
      </div>
      <div className="flex justify-end">
        <Button onClick={onClose}>Close</Button>
      </div>
    </Dialog>
  );
}

// The way to the whole goal, and to what the drawing does for it.
function ReadGoal(words: { readonly goal: ReactNode; readonly summary: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="shrink-0 cursor-pointer rounded-sm font-semibold underline decoration-line-strong underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        Read the goal
      </button>
      {open ? <GoalDialog {...words} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/**
 * One quiet line on the ground over a normal chat: what its drawing does, cut where the line ends, and
 * the way to the whole of it with what the person asked. A workflow has its Plan for this. Where the
 * drawing is narrow too little of it would be left, so only the way stays.
 */
export function GoalLine({
  goal,
  summary,
  says = summary,
}: {
  /** What reads the goal once the window is open. */
  readonly goal: ReactNode;
  readonly summary: string;
  /** What stands on the line instead of the summary, which the window then still has. */
  readonly says?: string | undefined;
}) {
  return (
    <div className="flex max-w-full min-w-0 items-baseline gap-x-2 self-start rounded-md bg-ground px-1.5 text-[0.8125rem] text-muted-foreground">
      <p className={`min-w-0 truncate ${says === summary ? "@max-5xl:hidden" : ""}`}>{says}</p>
      <ReadGoal goal={goal} summary={summary} />
    </div>
  );
}
