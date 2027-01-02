// The first level of the panel: the whole workflow, beside its drawing or over it.
import type { WorkView } from "@combraton/drawing/views";
import { PanelRightIcon } from "lucide-react";

import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { PausedHere } from "../errors/pause-foot.tsx";
import { useHost, type WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { shownRun, withEdits } from "../work/reading.ts";
import { panelPlace } from "../work/side-panel.tsx";
import { ShowDrawing } from "./step-sheet.tsx";
import type { Frame } from "./use-frame.ts";
import { WorkflowHead, workflowTitle } from "./workflow-head.tsx";
import { WorkflowTabs } from "./workflow-tabs.tsx";

// Where the head and the tabs would leave no room below them, all of it scrolls.
const lowScrolls =
  "relative flex min-h-0 flex-1 flex-col [@container_panel_(max-height:24rem)]:block [@container_panel_(max-height:24rem)]:overflow-auto";

/** What stands beside a drawing while no card is chosen. */
export function WorkflowPanel({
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
  const { PanelRoom } = useHost();
  const { drawing } = useDrawingEdits(work);
  const run = shownRun(work, place.runId);
  return (
    <aside aria-label={workflowTitle} data-level="workflow" className={`${panelPlace} bg-card`}>
      <PanelRoom isNarrow={false} />
      <div className={lowScrolls}>
        <WorkflowHead work={withEdits(work, run, drawing)} run={run}>
          {frame.isNarrow ? (
            <ShowDrawing onPress={frame.toDrawing} />
          ) : (
            <Button
              size="icon"
              className="size-8"
              aria-label="Hide this panel"
              title="Hide this panel"
              onClick={frame.hide}
            >
              <PanelRightIcon aria-hidden />
            </Button>
          )}
        </WorkflowHead>
        <WorkflowTabs
          {...{ work, run, place, onPlace }}
          toPart={frame.toPart}
          first={<PausedHere run={run} stepId={null} projectId={work.projectId} />}
          tab={frame.tab}
          onTab={(whole) => onPlace({ runId: place.runId, whole })}
        />
      </div>
    </aside>
  );
}
