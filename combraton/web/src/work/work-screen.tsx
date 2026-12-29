import { type ReactNode, useRef } from "react";

import { CommandsInSight } from "../bars/commands-to-read.tsx";
import { ComparePage } from "../compare/compare-page.tsx";
import { useShownPaths } from "../drawing/use-shown-paths.ts";
import { useFrame } from "../frame/use-frame.ts";
import { useNarrow } from "../frame/use-narrow.ts";
import { WorkflowPage } from "../frame/workflow-page.tsx";
import { DrawnProjectContext } from "../host.ts";
import { PageKeys } from "../keys/page-keys.tsx";
import { Button, ProblemNote } from "../parts/index.ts";
import { ReceiptPage } from "../receipt/receipt-page.tsx";
import { useCloseChanges } from "../step/kept-changes.ts";
import { ArchivedNote } from "./archived-note.tsx";
import { DrawingWithPanel } from "./drawing-with-panel.tsx";
import { isWorkflowPage, shownRun } from "./reading.ts";
import { useEscape } from "./use-escape.ts";
import { WorkHeader } from "./work-header.tsx";
import type { WorkScreenProps } from "./work-screen-props.ts";

/** The page of a piece of work: its header, and the drawing, the comparison or the receipt. */
export function WorkScreen(
  given: WorkScreenProps & {
    /** Watches the work again. Left out where nothing is watched. */
    readonly onRetry?: () => void;
    /** What the app has to say or ask at this work, in a line of its own. */
    readonly note?: ReactNode;
  },
) {
  const { work, plainChat, problem, onRetry, note = null } = given;
  const box = useRef<HTMLDivElement>(null);
  const isNarrow = useNarrow(box);
  const paths = useShownPaths({ ...given, isMeasured: isNarrow !== null });
  useCloseChanges(work);
  const frame = useFrame({ ...given, place: paths.place }, isNarrow, box);
  const place = { ...paths.place, stepId: frame.stepId };
  // In a small window what the app asks stands behind "More", and takes no line from the page.
  const props = { ...given, place, paths, frame, note: frame.isNarrow ? null : note };
  const run = shownRun(work, place.runId);
  useEscape(box, frame.close, frame.leave);
  const isWorkflow = isWorkflowPage(work, place);
  const isBehind = isWorkflow || place.page === "compare" || place.page === "receipt";
  return (
    <PageKeys>
      <div ref={box} className="flex min-h-0 flex-1 flex-col bg-background text-foreground">
        <WorkHeader {...props} folded={frame.isNarrow ? { note } : null} />
        {/* Over the drawing it does not stand over the panel too. */}
        {isBehind ? props.note : null}
        <ArchivedNote workId={work.workId} />
        <Wrong {...{ problem, onRetry }} />
        {place.page === "compare" ? (
          <ComparePage {...props} />
        ) : place.page === "receipt" && run !== null ? (
          <ReceiptPage {...props} run={run} />
        ) : (
          <CommandsInSight
            key={work.workId}
            work={work}
            isDraft={props.plainChat === null && work.runs.length === 0}
            onPlan={() => frame.toWorkflow("plan")}
          >
            <DrawnProjectContext value={plainChat?.inProject === false ? null : work.projectId}>
              {isWorkflow ? <WorkflowPage {...props} /> : <DrawingWithPanel {...props} />}
            </DrawnProjectContext>
          </CommandsInSight>
        )}
      </div>
    </PageKeys>
  );
}

// What went wrong with the page as a whole.
function Wrong({
  problem,
  onRetry,
}: Pick<WorkScreenProps, "problem"> & { readonly onRetry: (() => void) | undefined }) {
  if (problem === null) return null;
  return (
    <div className="p-3">
      <ProblemNote problem={problem}>
        {onRetry ? (
          <Button size="small" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </ProblemNote>
    </div>
  );
}
