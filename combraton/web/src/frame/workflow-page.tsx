// The whole workflow on a page of its own, where "Chat" in the switch at the top leads.
import type { WorkView } from "@combraton/drawing/views";

import { StepChats } from "../ask/step-chats.tsx";
import { RunFoot } from "../bars/run-foot.tsx";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { PausedHere } from "../errors/pause-foot.tsx";
import type { WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { DrawingIcon } from "../parts/drawing-icon.tsx";
import { shownRun, withEdits } from "../work/reading.ts";
import type { Frame } from "./use-frame.ts";
import { WorkflowHead } from "./workflow-head.tsx";
import { WorkflowTabs } from "./workflow-tabs.tsx";

/** The page: the same head and tabs as in the panel, in the middle and without the drawing. */
export function WorkflowPage({
  work,
  place,
  onPlace,
  frame,
}: {
  readonly work: WorkView;
  readonly place: WorkPlace;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly frame: Frame;
}) {
  const { drawing } = useDrawingEdits(work);
  const { runId } = place;
  const run = shownRun(work, runId);
  return (
    // Not a container called "work": there is no drawing beside these tabs that says things for them.
    // In a low window, such as over a keyboard on the screen, all of it scrolls.
    <main
      data-level="workflow"
      className="@container relative flex min-h-0 flex-1 flex-col bg-card scrollbar-gutter-both [@media(max-height:36rem)]:block [@media(max-height:36rem)]:overflow-auto"
    >
      <div className="mx-auto w-full max-w-190">
        <WorkflowHead work={withEdits(work, run, drawing)} run={run}>
          <Button size="small" onClick={frame.leave ?? frame.toDrawing}>
            <DrawingIcon />
            Show the drawing
          </Button>
        </WorkflowHead>
      </div>
      <WorkflowTabs
        {...{ work, run, place }}
        isPage
        first={
          <>
            <PausedHere run={run} stepId={null} projectId={work.projectId} />
            <StepChats work={work} runId={runId} />
          </>
        }
        onPlace={onPlace}
        toPart={frame.toPart}
        tab={frame.tab}
        onTab={(whole) => onPlace({ page: "workflow", runId, whole })}
      />
      <RunFoot {...{ work, place, onPlace }} />
    </main>
  );
}
