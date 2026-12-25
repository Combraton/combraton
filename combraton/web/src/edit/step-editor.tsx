import type { Step, Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { filledLabels } from "../drawing/words.ts";
import { ProjectContext, type WorkPlace } from "../host.ts";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { StepPanel } from "../step/step-panel.tsx";
import { stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { BlankAnswers } from "./blank-answers.tsx";
import { everyProblem, problemKey } from "./checks.ts";
import type { Drawing, DrawingStore, Edits } from "./drawing-store.ts";
import { History } from "./history.tsx";
import { Notices } from "./notices.tsx";
import { FixButton } from "./problem-list.tsx";
import { SaveLine } from "./save-line.tsx";
import { StepFields } from "./step-fields.tsx";
import { StepOrder } from "./step-order.tsx";
import { useDrawingEdits } from "./use-drawing-edits.ts";

// What is wrong with this step, at the top where it is seen first.
function StepProblems({
  work,
  drawing,
  stepId,
  store,
}: {
  readonly work: WorkView;
  readonly drawing: Drawing;
  readonly stepId: string;
  readonly store: DrawingStore;
}) {
  const here = everyProblem(work, drawing)
    .filter((problem) => problem.stepId === stepId)
    .toSorted((one, other) => other.level.localeCompare(one.level));
  return here.map((problem) => (
    <div
      key={problemKey(problem)}
      className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${problem.level === "mustFix" ? "border-error/40 bg-error-surface" : "text-muted-foreground"}`}
    >
      <p className="min-w-0 flex-1 wrap-anywhere">
        {problem.level === "mustFix" ? "To fix: " : "Worth a look: "}
        {problem.text}
      </p>
      <FixButton drawing={drawing} problem={problem} store={store} />
    </div>
  ));
}

// What the last change did, the way back, and whether it was saved.
function Saved({ edits }: { readonly edits: Edits & { readonly store: DrawingStore } }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SaveLine edits={edits} className="min-w-0 flex-1 text-sm" />
        <History edits={edits} />
      </div>
      <Notices edits={edits} />
    </>
  );
}

// The fields of the step that is open, and where it stands.
function OpenStep({
  work,
  step,
  drawing,
  store,
  added,
  onAdded,
  onRemoved,
}: {
  readonly work: WorkView;
  readonly step: Step;
  readonly drawing: Drawing;
  readonly store: DrawingStore;
  readonly added: boolean;
  readonly onAdded: (stepId: string) => void;
  readonly onRemoved: () => void;
}) {
  return (
    <ProjectContext value={work.projectId}>
      <StepProblems work={work} drawing={drawing} stepId={step.id} store={store} />
      <StepFields key={step.id} step={step} drawing={drawing} store={store} added={added} />
      <BlankAnswers drawing={drawing} store={store} stepId={step.id} />
      <StepOrder
        step={step}
        drawing={drawing}
        store={store}
        onAdded={onAdded}
        onRemoved={onRemoved}
      />
    </ProjectContext>
  );
}

const titleOf = (workflow: Workflow, drawing: Drawing, stepId: string) =>
  stepName(filledLabels(workflow, drawing.values), stepId) || "A step without a name";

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
  // The step that was just added here: the keyboard goes to its name.
  const [added, setAdded] = useState<string | null>(null);
  // While an agent draws, nothing can be changed.
  if (!drawing || work.state === "drawing") {
    return <StepPanel work={work} run={null} stepId={stepId} onPlace={onPlace} onClose={onClose} />;
  }
  const step = drawing.workflow.steps.find((one) => one.id === stepId);
  return (
    <SidePanel title={titleOf(drawing.workflow, drawing, stepId)} onClose={onClose}>
      <div
        ref={keepKeyboard}
        tabIndex={-1}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-3 outline-none"
        onBlur={store.leaveField}
      >
        <Saved edits={edits} />
        {step ? (
          <OpenStep
            work={work}
            step={step}
            drawing={drawing}
            store={store}
            added={added === step.id}
            onAdded={(id) => {
              setAdded(id);
              onPlace({ stepId: id });
            }}
            onRemoved={onClose}
          />
        ) : (
          <p className="text-sm text-muted-foreground">This step is not in the drawing any more.</p>
        )}
      </div>
    </SidePanel>
  );
}
