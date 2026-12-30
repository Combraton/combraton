// "Start from a step", first half: the person presses the card where the new run is to start. The
// result of the old run stays beside its drawing.
import type { CallError, RunView, StartPlace, WorkView } from "@combraton/drawing/views";
import { type ReactNode, useEffect, useRef } from "react";

import type { Frame } from "../frame/use-frame.ts";
import { WorkflowPanel } from "../frame/workflow-panel.tsx";
import type { WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { stepName } from "../work/reading.ts";
import { StillDrawing } from "./drawing-to-begin.tsx";
import { whyNoPlace } from "./start-words.ts";

interface ChooseProps {
  /** The work with the run that the new one goes on from. */
  readonly work: WorkView;
  readonly run: RunView;
  readonly place: WorkPlace;
  readonly frame: Frame;
  /** Where a run can start. `null` until the server has said it. */
  readonly places: readonly StartPlace[] | null;
  /** Why it can start nowhere. */
  readonly problem: CallError | null;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}

// What the person has to know now: what to press, or why the last press led nowhere.
function wordsOf({ run, place, places, problem }: ChooseProps): readonly [string, string] {
  if (problem)
    return ["No new run can start here now.", `${problem.message} ${problem.nextAction}`];
  const none = places && whyNoPlace(run, places);
  if (none) return ["No new run can start here.", none];
  const pressed = places?.find(({ stepId }) => stepId === place.stepId);
  if (pressed && !pressed.canStart) {
    const name = `“${stepName(run.workflow, pressed.stepId)}”`;
    return [`${name} cannot be the start.`, `${pressed.why} ${pressed.nextAction}`];
  }
  return ["Choose the step to start from", "Press a card. The steps before it are taken over."];
}

function Line({ onBack, children }: { readonly onBack: () => void; readonly children: ReactNode }) {
  return (
    <>
      <div role="status" className="min-w-0 flex-[1_1_12rem] wrap-anywhere">
        {children}
      </div>
      <Button size="small" onClick={onBack}>
        Back to the result
      </Button>
      <kbd
        aria-hidden
        className="shrink-0 rounded-[5px] border border-input bg-card px-1.25 font-sans text-xs @max-lg:hidden"
      >
        Esc
      </kbd>
    </>
  );
}

/** The drawing of the old run, where a press on a card answers. */
export function ChooseStep(props: ChooseProps) {
  const { work, run, place, frame, onPlace } = props;
  const { runId } = run;
  const title = useRef<HTMLHeadingElement>(null);
  // The button that led here is gone.
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  const [what, how] = wordsOf(props);
  return (
    <div data-choosing className="@container/work relative flex min-h-0 flex-1">
      <main className="@container flex min-h-0 min-w-0 flex-1 flex-col">
        <StillDrawing
          {...{ work, run }}
          openId={null}
          onOpen={(stepId) => onPlace({ page: "from", runId, stepId })}
          line={
            <Line onBack={frame.toResult}>
              <h2
                ref={title}
                tabIndex={-1}
                className="me-2 inline rounded-sm font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {what}
              </h2>
              <span>{how}</span>
            </Line>
          }
          bar={null}
        />
      </main>
      {frame.isAlone ? null : (
        <WorkflowPanel
          {...{ work, frame }}
          place={{ ...place, stepId: null }}
          // Another tab is only looked at. The question stays.
          onPlace={(next) =>
            onPlace(next.whole && !next.page ? { page: "from", runId, whole: next.whole } : next)
          }
        />
      )}
    </div>
  );
}
