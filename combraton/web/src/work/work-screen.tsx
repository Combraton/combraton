import { type ComponentProps, type ReactNode, useRef } from "react";

import { isAgainPage, RunAgainPage } from "../again/run-again-page.tsx";
import { CommandsInSight } from "../bars/commands-to-read.tsx";
import { ComparePage } from "../compare/compare-page.tsx";
import { useShownPaths } from "../drawing/use-shown-paths.ts";
import { useFrame } from "../frame/use-frame.ts";
import { useNarrow } from "../frame/use-narrow.ts";
import { WorkflowPage } from "../frame/workflow-page.tsx";
import { DrawnProjectContext } from "../host.ts";
import { PageKeys } from "../keys/page-keys.tsx";
import { ReceiptPage } from "../receipt/receipt-page.tsx";
import { useCloseChanges } from "../step/kept-changes.ts";
import { ArchivedNote } from "./archived-note.tsx";
import { DrawingWithPanel } from "./drawing-with-panel.tsx";
import { PageProblem, WhileLost } from "./page-problem.tsx";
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
  const { work, problem, onRetry, note = null } = given;
  const box = useRef<HTMLDivElement>(null);
  const isNarrow = useNarrow(box);
  const paths = useShownPaths({ ...given, isMeasured: isNarrow !== null });
  useCloseChanges(work);
  const frame = useFrame({ ...given, place: paths.place }, isNarrow, box);
  const place = { ...paths.place, stepId: frame.stepId };
  // In a small window what the app asks stands behind "More", and takes no line from the page.
  const props = { ...given, place, paths, frame, note: frame.isNarrow ? null : note };
  useEscape(box, frame.close, frame.leave);
  const isBehind =
    isWorkflowPage(work, place) || place.page === "compare" || place.page === "receipt";
  return (
    <PageKeys>
      <WhileLost {...{ work, problem }}>
        <div ref={box} className="flex min-h-0 flex-1 flex-col bg-background text-foreground">
          <WorkHeader {...props} folded={frame.isNarrow ? { note } : null} />
          {/* Over the drawing it does not stand over the panel too. */}
          {isBehind ? props.note : null}
          <ArchivedNote workId={work.workId} />
          <PageProblem {...{ work, problem, onRetry }} />
          <Shown {...props} />
        </div>
      </WhileLost>
    </PageKeys>
  );
}

// What stands under the top line at this place of the work.
function Shown(props: ComponentProps<typeof DrawingWithPanel>) {
  const { work, place, plainChat, frame } = props;
  const run = shownRun(work, place.runId);
  if (place.page === "compare") return <ComparePage {...props} />;
  if (place.page === "receipt" && run !== null) return <ReceiptPage {...props} run={run} />;
  const isAgain = isAgainPage(place, run);
  return (
    <CommandsInSight
      key={work.workId}
      work={work}
      isDraft={plainChat === null && work.runs.length === 0}
      isAgain={isAgain}
      // The question before another run shows every command itself.
      onPlan={() => (isAgain ? undefined : frame.toWorkflow("plan"))}
    >
      <DrawnProjectContext value={plainChat?.inProject === false ? null : work.projectId}>
        {isAgainPage(place, run) ? (
          <RunAgainPage {...props} run={run} />
        ) : isWorkflowPage(work, place) ? (
          <WorkflowPage {...props} />
        ) : (
          <DrawingWithPanel {...props} />
        )}
      </DrawnProjectContext>
    </CommandsInSight>
  );
}
