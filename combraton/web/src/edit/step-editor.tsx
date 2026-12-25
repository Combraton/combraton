import type { Step, Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { filledLabels } from "../drawing/words.ts";
import { ProjectContext, type WorkPlace } from "../host.ts";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { StepMark } from "../parts/step-mark.tsx";
import { notStartedWords } from "../step/facts.tsx";
import { StepPanel } from "../step/step-panel.tsx";
import { savedAsTyped } from "../work/keeps-words.ts";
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
      <p className="min-w-32 flex-1 wrap-anywhere">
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
      {/* Without a word and without the two buttons, the row leaves no gap. */}
      <div className="flex flex-wrap items-center gap-2 @min-[860px]/work:has-[p:empty]:-mb-4">
        <SaveLine edits={edits} className="min-w-32 flex-1 text-sm" />
        {/* Beside the drawing the bar has them. */}
        <div className="@min-[860px]/work:hidden">
          <History edits={edits} />
        </div>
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

interface EditorProps {
  readonly work: WorkView;
  readonly stepId: string;
  /** Goes to another step, for example to one that was just added. */
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly onClose: () => void;
}

// The fields of the step, or a sentence when the drawing has lost it.
function Fields({
  work,
  onPlace,
  onClose,
  edits,
  drawing,
  step,
}: Omit<EditorProps, "stepId"> & {
  readonly edits: ReturnType<typeof useDrawingEdits>;
  readonly drawing: Drawing;
  readonly step: Step | undefined;
}) {
  const { store } = edits;
  // The step that was just added here: the keyboard goes to its name.
  const [added, setAdded] = useState<string | null>(null);
  const open = (id: string) => {
    setAdded(id);
    onPlace({ stepId: id });
  };
  return (
    <div
      ref={keepKeyboard}
      {...savedAsTyped}
      tabIndex={-1}
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto px-4 pt-2 pb-5 outline-none"
      onBlur={store.leaveField}
    >
      <Saved edits={edits} />
      {step ? (
        <OpenStep
          {...{ work, step, drawing, store }}
          added={added === step.id}
          onAdded={open}
          onRemoved={onClose}
        />
      ) : (
        <p className="text-sm text-muted-foreground">This step is not in the drawing any more.</p>
      )}
    </div>
  );
}

/** What a click on a card opens before the first run: the fields of the step, and where it stands. */
export function StepEditor({ work, stepId, onPlace, onClose }: EditorProps) {
  const edits = useDrawingEdits(work);
  const { drawing } = edits;
  // While an agent draws, nothing can be changed.
  if (!drawing || work.state === "drawing") {
    return <StepPanel {...{ work, stepId, onPlace, onClose }} run={null} />;
  }
  const step = drawing.workflow.steps.find((one) => one.id === stepId);
  return (
    <SidePanel
      mark={step ? <StepMark agent={"agent" in step ? step.agent : null} kind={step.kind} /> : null}
      title={titleOf(drawing.workflow, drawing, stepId)}
      about={step ? <p>{notStartedWords(step)}</p> : null}
      onClose={onClose}
    >
      <Fields {...{ work, onPlace, onClose, edits, drawing, step }} />
    </SidePanel>
  );
}
