import { type ComponentProps, type ReactNode, useRef } from "react";

import { AllRunsContext, useListOfRuns } from "../again/all-runs.ts";
import { CopiedAround } from "../again/copied.tsx";
import { CopyQuestion } from "../again/copy-question.tsx";
import { FromStepPage, isFromPage } from "../again/from-step-page.tsx";
import { OldRunLine, OldRunWaits } from "../again/old-run.tsx";
import { isAgainPage, RunAgainPage } from "../again/run-again-page.tsx";
import { useShownWork } from "../again/use-shown-work.ts";
import { CommandsInSight } from "../bars/commands-to-read.tsx";
import { ComparePage } from "../compare/compare-page.tsx";
import { useShownPaths } from "../drawing/use-shown-paths.ts";
import { useFrame } from "../frame/use-frame.ts";
import { useNarrow } from "../frame/use-narrow.ts";
import { WorkflowPage } from "../frame/workflow-page.tsx";
import { DrawnProjectContext } from "../host.ts";
import { PageKeys } from "../keys/page-keys.tsx";
import { OpenProposalAround } from "../mending/open-proposal.tsx";
import { ReceiptPage } from "../receipt/receipt-page.tsx";
import { useCloseChanges } from "../step/kept-changes.ts";
import { ArchivedNote } from "./archived-note.tsx";
import { DrawingWithPanel } from "./drawing-with-panel.tsx";
import { PageProblem, WhileLost } from "./page-problem.tsx";
import { isWorkflowPage, shownRun } from "./reading.ts";
import { useEscape } from "./use-escape.ts";
import { WorkHeader } from "./work-header.tsx";
import type { WorkScreenProps } from "./work-screen-props.ts";
import { SavedWorkContext, workWithoutKeys } from "./work-without-keys.ts";

/** The page of a piece of work: its header, and the drawing, the comparison or the receipt. */
export function WorkScreen(
  props: WorkScreenProps & {
    /** Watches the work again. Left out where nothing is watched. */
    readonly onRetry?: () => void;
    /** What the app has to say or ask at this work, in a line of its own. */
    readonly note?: ReactNode;
  },
) {
  const { work } = props;
  return (
    <SavedWorkContext value={work}>
      <Screen {...props} work={workWithoutKeys(work)} />
    </SavedWorkContext>
  );
}

function Screen(given: ComponentProps<typeof WorkScreen>) {
  const { problem, onRetry, onPlace, note = null } = given;
  const box = useRef<HTMLDivElement>(null);
  const isNarrow = useNarrow(box);
  const all = useListOfRuns(given);
  const { work, oldId, waits } = useShownWork(given, all);
  const shown = { ...given, work };
  const paths = useShownPaths({ ...shown, isMeasured: isNarrow !== null });
  useCloseChanges(given.work);
  const frame = useFrame({ ...shown, place: paths.place }, isNarrow, box);
  const place = { ...paths.place, stepId: frame.stepId };
  // In a small window what the app asks stands behind "More", and takes no line from the page.
  const props = { ...shown, place, paths, frame, note: frame.isNarrow ? null : note };
  useEscape(box, frame.close, frame.leave);
  const isBehind =
    isWorkflowPage(work, place) || place.page === "compare" || place.page === "receipt";
  return (
    <PageKeys>
      <WhileLost {...{ work: given.work, problem }}>
        <AllRunsContext value={all}>
          <div ref={box} className="flex min-h-0 flex-1 flex-col bg-background text-foreground">
            <WorkHeader {...props} folded={frame.isNarrow ? { note } : null} />
            {oldId === null ? null : <OldRunLine runId={oldId} onPlace={onPlace} />}
            {/* Over the drawing it does not stand over the panel too. */}
            {isBehind ? props.note : null}
            <ArchivedNote workId={work.workId} />
            <PageProblem {...{ work, problem, onRetry }} />
            {isFromPage(place, given.work) && given.plainChat === null ? (
              // Its panel has the chat, which speaks of the proposals too.
              <OpenProposalAround {...{ work, frame }} isPage={false} isOldRun={oldId !== null}>
                <FromStepPage {...{ place, onPlace, frame }} shown={{ work, oldId, waits }} />
              </OpenProposalAround>
            ) : waits === null ? (
              // Another run is another drawing: nothing of the last one stays on the screen.
              <Shown key={oldId} {...props} isOldRun={oldId !== null} />
            ) : (
              <OldRunWaits {...{ waits, onPlace }} />
            )}
          </div>
          <CopyQuestion work={given.work} />
        </AllRunsContext>
      </WhileLost>
    </PageKeys>
  );
}

// What stands under the top line at this place of the work.
function Shown({
  isOldRun,
  ...props
}: ComponentProps<typeof DrawingWithPanel> & { readonly isOldRun: boolean }) {
  const { work, place, plainChat, frame } = props;
  const run = shownRun(work, place.runId);
  const isPage = isWorkflowPage(work, place);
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
        <OpenProposalAround {...{ work, frame, isPage, isOldRun }}>
          <CopiedAround work={work} onPlace={props.onPlace}>
            {isAgainPage(place, run) ? (
              <RunAgainPage {...props} run={run} />
            ) : isPage ? (
              <WorkflowPage {...props} />
            ) : (
              <DrawingWithPanel {...props} />
            )}
          </CopiedAround>
        </OpenProposalAround>
      </DrawnProjectContext>
    </CommandsInSight>
  );
}
