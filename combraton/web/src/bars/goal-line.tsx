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

/** The way to the whole goal, and to what the drawing does for it. */
export function ReadGoal(words: { readonly goal: ReactNode; readonly summary: string }) {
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
 * One quiet line on the ground: what the drawing does, cut where the line ends, and the way to the
 * whole of it with the person's goal. Where the drawing is narrow too little of it would be left, so
 * only the way stays.
 */
export function GoalLine({
  goal,
  summary,
  says = summary,
  hints,
  inStrip = false,
  children,
}: {
  /** What the person wrote, or what reads it once the window is open. */
  readonly goal: ReactNode;
  readonly summary: string;
  /** What stands on the line instead of the summary, which the window then still has. */
  readonly says?: string | undefined;
  /** What else helps to read this drawing, each a sentence. */
  readonly hints: readonly string[];
  /** Over a narrow drawing the way stands beside the strip already. */
  readonly inStrip?: boolean;
  /** A button at the end of the line. */
  readonly children?: ReactNode;
}) {
  const nothingLeft = inStrip && hints.length === 0 ? "@max-5xl:hidden" : "";
  return (
    // The room between the words and the button is that of the drawing.
    <div
      className={`pointer-events-none! flex w-full flex-col items-start justify-between gap-x-4 gap-y-1 *:pointer-events-auto @lg:flex-row ${nothingLeft}`}
    >
      <div className="flex max-w-full min-w-0 flex-col gap-x-4 gap-y-0.5 rounded-md bg-ground px-1.5 text-[0.8125rem] text-muted-foreground @5xl:flex-row @5xl:items-baseline">
        <div className={`flex min-w-0 items-baseline gap-x-2 ${inStrip ? "@max-5xl:hidden" : ""}`}>
          <p className={`min-w-0 truncate ${says === summary ? "@max-5xl:hidden" : ""}`}>{says}</p>
          <ReadGoal goal={goal} summary={summary} />
        </div>
        {hints.map((hint) => (
          <p key={hint} className="@5xl:max-w-1/2 @5xl:shrink-0">
            {hint}
          </p>
        ))}
      </div>
      {children ? (
        <div className="shrink-0 rounded-(--control-radius) bg-ground">{children}</div>
      ) : null}
    </div>
  );
}
