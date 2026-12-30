import type { WorkView } from "@combraton/drawing/views";

import { Strip } from "../bars/strip.tsx";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { DrawingNow } from "../start/drawing-now.tsx";
import { ChangeAnswered } from "./change-in-words.tsx";
import { DrawAgain } from "./draw-again.tsx";
import { Notices } from "./notices.tsx";
import { useDrawingEdits } from "./use-drawing-edits.ts";

/**
 * Over a drawing that has not run yet, only what cannot wait: who is drawing it, what an agent made of
 * it, and what to decide so that it is saved. Everything else about it stands in the Plan.
 */
export function EditBar({
  work,
  isStepOpen = false,
}: {
  readonly work: WorkView;
  /** The panel of a step says itself what to decide about saving. */
  readonly isStepOpen?: boolean;
}) {
  const edits = useDrawingEdits(work);
  const { both, failed, news, loopGone } = edits;
  const hasNotice = both.length > 0 || failed !== null || news !== null || loopGone !== null;
  const bar =
    work.state === "drawing" ? (
      // A new drawing begins with its own clock and its own Stop. The first one has them under the ground.
      work.workflow && <DrawingNow key={work.drawnBy?.startedAt} work={work} />
    ) : work.state === "couldNotDraw" ? (
      <DrawAgain work={work} />
    ) : work.workflow ? (
      <>
        <ChangeAnswered work={work} />
        {hasNotice && !isStepOpen ? (
          <Strip edge="waiting">
            <div className="py-1.5">
              <Notices edits={edits} />
            </div>
          </Strip>
        ) : null}
      </>
    ) : null;
  return (
    bar && (
      <div
        ref={keepKeyboard}
        tabIndex={-1}
        // Below each other they are as high as their words, whatever width they ask for in a row.
        className="flex flex-col gap-1.5 outline-none *:flex-none empty:hidden"
      >
        {bar}
      </div>
    )
  );
}
