import type { CallError, WorkView } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { DrawingNow } from "../start/drawing-now.tsx";
import { DraftBar } from "./draft-bar.tsx";
import { DrawAgain } from "./draw-again.tsx";

/** Over a drawing that has not run yet: who is drawing it, or how to change it. */
export function EditBar({
  work,
  place,
  onPlace,
  onProblem,
}: {
  readonly work: WorkView;
  /** `stepId` is the step that is open in the `StepEditor`. */
  readonly place: WorkPlace;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  /** Shows why the agent could not be asked for a change, or clears it as it is asked. */
  readonly onProblem: (problem: CallError | null) => void;
}) {
  const bar =
    work.state === "drawing" ? (
      // A new drawing begins with its own clock and its own Stop.
      <DrawingNow key={work.drawnBy?.startedAt} work={work} />
    ) : work.state === "couldNotDraw" ? (
      <DrawAgain work={work} />
    ) : work.workflow ? (
      <DraftBar key={work.workId} openId={place.stepId} {...{ work, onPlace, onProblem }} />
    ) : null;
  return (
    bar && (
      <div ref={keepKeyboard} tabIndex={-1} className="outline-none">
        {bar}
      </div>
    )
  );
}
