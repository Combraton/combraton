import type { WorkView } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";
import { StepPanel } from "../step/step-panel.tsx";
import { BlankAnswers } from "./blank-answers.tsx";
import { everyProblem } from "./checks.ts";
import type { DrawingStore, Edits } from "./drawing-store.ts";
import { History } from "./history.tsx";
import { Notices } from "./notices.tsx";
import { SaveLine } from "./save-line.tsx";
import { StepForm } from "./step-form.tsx";
import { useDrawingEdits } from "./use-drawing-edits.ts";

// What the last change did, the way back, and whether it was saved.
function Saved({ edits }: { readonly edits: Edits & { readonly store: DrawingStore } }) {
  return (
    <>
      {/* Without a word and without the two buttons, the row leaves no gap. */}
      <div className="flex flex-wrap items-center gap-2 @min-beside/work:has-[p:empty]:-mb-4">
        <SaveLine edits={edits} className="min-w-32 flex-1 text-sm" />
        {/* Beside the drawing the bar has them. */}
        <div className="@min-beside/work:hidden">
          <History edits={edits} />
        </div>
      </div>
      <Notices edits={edits} />
    </>
  );
}

/** What a click on a card opens before the first run: the fields of the step, and where it stands. */
export function StepEditor({
  work,
  stepId,
  onPlace,
  onClose,
}: {
  readonly work: WorkView;
  readonly stepId: string;
  /** Goes to another step, for example to one that was just added. */
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onClose: () => void;
}) {
  const edits = useDrawingEdits(work);
  const { drawing, store } = edits;
  // While an agent draws, nothing can be changed.
  if (!drawing || work.state === "drawing") {
    return <StepPanel {...{ work, stepId, onPlace, onClose }} run={null} />;
  }
  return (
    <StepForm
      {...{ stepId, drawing, store, onClose }}
      workId={work.workId}
      projectId={work.projectId}
      problems={everyProblem(work, drawing)}
      saved={<Saved edits={edits} />}
      answers={<BlankAnswers drawing={drawing} store={store} stepId={stepId} />}
      onOpen={(next) => onPlace({ stepId: next })}
    />
  );
}
