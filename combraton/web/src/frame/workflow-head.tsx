// The head of the whole workflow: its sign, where it is, and one button at the right.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { HistoryIcon } from "lucide-react";
import type { ReactNode } from "react";

import { isOldRun, listedRun, useAllRuns } from "../again/all-runs.ts";
import { numberedWords } from "../again/run-list-words.ts";
import { breakButtons } from "../parts/button.tsx";
import { DrawingIcon } from "../parts/drawing-icon.tsx";
import { useLost } from "../parts/lost.ts";
import { stepDot } from "../parts/state-word.tsx";
import { useNow } from "../parts/use-now.ts";
import { counted } from "../receipt/words.ts";
import { dotTones, headWords, manySteps, stepsDone } from "./head-words.ts";

/** What the panel and the page of it are called. */
export const workflowTitle = "The whole workflow";

// A line that fills, for a workflow with too many steps for a row of dots. Its words stand before it.
function DoneLine({ run }: { readonly run: RunView }) {
  const { done, all } = stepsDone(run);
  return (
    <span
      aria-hidden
      className="inline-block h-1.5 w-30 max-w-full shrink overflow-hidden rounded-full bg-secondary"
    >
      <span className="block h-full bg-line-loud" style={{ width: `${(done / all) * 100}%` }} />
    </span>
  );
}

// A dot for each step. The words before them say it too, and each card says its own state.
function Dots({ work, run }: { readonly work: WorkView; readonly run: RunView | null }) {
  const isLost = useLost() !== null;
  // What was at work is not known without a connection: it is neither at work nor done.
  const tones = dotTones(work, run).map((tone) => (isLost && tone === "working" ? null : tone));
  if (tones.length >= manySteps) return run === null ? null : <DoneLine run={run} />;
  const stopped = tones.filter((tone) => tone === "stopped").length;
  return (
    <>
      <span aria-hidden data-dots className="flex shrink-0 items-center gap-1">
        {tones.map((tone, at) => (
          // oxlint-disable-next-line react/no-array-index-key -- the dots are the places of the steps
          <span key={at} className={`size-2 ${stepDot(tone)}`} />
        ))}
      </span>
      {stopped === 0 ? null : <span className="sr-only">{counted(stopped, "step")} stopped</span>}
    </>
  );
}

/** Says of which workflow the parts below are, in the panel and on a page of its own. */
export function WorkflowHead({
  work,
  run,
  children,
}: {
  readonly work: WorkView;
  readonly run: RunView | null;
  /** The button at the right. */
  readonly children: ReactNode;
}) {
  const now = useNow(work.state === "drawing" && run === null);
  const lost = useLost();
  const all = useAllRuns();
  const isOver = run !== null && run.endedAt !== null;
  const words = lost === null || isOver ? headWords(work, run, now) : `Last seen at ${lost}`;
  // A number says something only where there is more than one.
  const listed = (all.list?.length ?? 0) > 1 ? listedRun(all.list, run?.runId) : undefined;
  const isOld = run !== null && isOldRun(all, run.runId);
  return (
    // On a phone with large letters the button stands below the words.
    <header
      className={`flex shrink-0 flex-wrap items-center gap-2.75 pt-3.25 pe-3.5 pb-2.75 ps-4.5 ${breakButtons}`}
    >
      <div className="flex min-w-0 flex-[1_1_9rem] items-center gap-2.75">
        <span
          aria-hidden
          className={`inline-flex size-7 shrink-0 items-center justify-center rounded-[7px] ${isOld ? "border border-input" : "bg-foreground text-card"}`}
        >
          {isOld ? <HistoryIcon className="size-4" /> : <DrawingIcon className="size-4" />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2
            tabIndex={-1}
            className="rounded-sm text-[1.0625rem] leading-5.5 font-bold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {workflowTitle}
          </h2>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] leading-4.5 text-muted-foreground">
            <p className="min-w-0 wrap-anywhere">
              {run && listed ? numberedWords(listed, run, words) : words}
            </p>
            <Dots work={work} run={run} />
          </div>
        </div>
      </div>
      {children}
    </header>
  );
}
