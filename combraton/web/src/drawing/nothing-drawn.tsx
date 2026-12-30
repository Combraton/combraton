import type { WorkView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { agentNames } from "../parts/agent-mark.tsx";
import { EmptyPlace } from "../parts/empty-place.tsx";
import { FirstDrawingNow } from "../start/drawing-now.tsx";
import { groundDots, Stage } from "./stage.tsx";

/** The ground before there is any card: an agent makes the first drawing, or could not. */
export function NothingDrawn({
  work,
  above,
}: {
  readonly work: WorkView;
  readonly above: ReactNode;
}) {
  const { drawnBy } = work;
  const isDrawing = work.state === "drawing";
  return (
    <Stage
      top={above}
      bottom={isDrawing ? <FirstDrawingNow key={drawnBy?.startedAt} work={work} /> : null}
    >
      {({ top, bottom }) => (
        <div
          className={`absolute inset-0 flex overflow-y-auto ${groundDots}`}
          style={{ paddingTop: top, paddingBottom: bottom }}
        >
          <EmptyPlace>
            {isDrawing ? (
              <>
                <b className="block text-base font-semibold">
                  {drawnBy ? agentNames[drawnBy.agent] : "An agent"} is drawing
                </b>
                All cards come at once, when it is done.
              </>
            ) : (
              "Nothing is drawn yet."
            )}
          </EmptyPlace>
        </div>
      )}
    </Stage>
  );
}
