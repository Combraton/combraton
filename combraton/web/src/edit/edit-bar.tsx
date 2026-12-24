import type { WorkView } from "@combraton/drawing/views";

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
}: {
  readonly work: WorkView;
  /** `stepId` is the step that is open in the `StepEditor`. */
  readonly place: WorkPlace;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const bar =
    work.state === "drawing" ? (
      // A new drawing begins with its own clock and its own Stop.
      <DrawingNow key={work.drawnBy?.startedAt} work={work} />
    ) : work.state === "couldNotDraw" ? (
      <DrawAgain work={work} />
    ) : work.workflow ? (
      <DraftBar key={work.workId} work={work} openId={place.stepId} onPlace={onPlace} />
    ) : null;
  return (
    bar && (
      <div
        ref={keepKeyboard}
        tabIndex={-1}
        className="mx-auto max-h-[45vh] w-full max-w-3xl shrink-0 overflow-auto px-4 pt-3 outline-none"
      >
        {bar}
      </div>
    )
  );
}
