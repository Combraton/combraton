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

/**
 * One quiet line on the ground: what the drawing does, cut where the line ends, and the way to the
 * whole of it with the person's goal.
 */
export function GoalLine({
  goal,
  summary,
  says = summary,
  hints,
  children,
}: {
  /** What the person wrote, or what reads it once the window is open. */
  readonly goal: ReactNode;
  readonly summary: string;
  /** What stands on the line instead of the summary, which the window then still has. */
  readonly says?: string | undefined;
  /** What else helps to read this drawing, each a sentence. */
  readonly hints: readonly string[];
  /** A button at the end of the line. */
  readonly children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex max-w-full flex-col gap-x-4 gap-y-0.5 self-start rounded-md bg-ground px-1.5 text-[0.8125rem] text-muted-foreground @5xl:flex-row @5xl:items-baseline">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        <p className="min-w-0 flex-[1_1_10rem] truncate">{says}</p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="shrink-0 cursor-pointer rounded-sm font-semibold underline decoration-line-strong underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          Read the goal
        </button>
        {children}
      </div>
      {hints.map((hint) => (
        <p key={hint} className="@5xl:max-w-1/2 @5xl:shrink-0">
          {hint}
        </p>
      ))}
      {open ? <GoalDialog goal={goal} summary={summary} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
