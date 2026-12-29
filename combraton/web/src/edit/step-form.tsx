// The panel with the fields of one step, for a draft and for a template.
import type { Problem, Step, Workflow } from "@combraton/drawing";
import { type ReactNode, useState } from "react";

import { filledLabels } from "../drawing/words.ts";
import { stepPlace } from "../frame/head-words.ts";
import { ProjectContext } from "../host.ts";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { StepMark } from "../parts/step-mark.tsx";
import { NotStarted } from "../step/facts.tsx";
import { savedAsTyped } from "../work/keeps-words.ts";
import { stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { problemKey } from "./checks.ts";
import type { Drawing } from "./drawing-store.ts";
import { FixButton } from "./problem-list.tsx";
import { StepFields } from "./step-fields.tsx";
import { StepOrder } from "./step-order.tsx";
import type { Changes } from "./store-state.ts";

interface FormProps {
  /** Its models are offered for a step. */
  readonly projectId: string;
  readonly stepId: string;
  readonly drawing: Drawing;
  readonly store: Changes;
  /** Those of the whole drawing. */
  readonly problems: readonly Problem[];
  /** What the last change did, and what became of it. */
  readonly saved: ReactNode;
  /** The person's answers that this step needs. */
  readonly answers?: ReactNode;
  /** Goes to another step, for example to one that was just added. */
  readonly onOpen: (stepId: string) => void;
  readonly onClose: () => void;
}

// What is wrong with this step, at the top where it is seen first.
function StepProblems({
  drawing,
  stepId,
  store,
  problems,
}: Pick<FormProps, "drawing" | "stepId" | "store" | "problems">) {
  const here = problems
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

// The fields of the step, or a sentence when the drawing has lost it.
function Fields(props: FormProps & { readonly step: Step | undefined }) {
  const { projectId, step, drawing, store, saved, answers, onOpen, onClose } = props;
  // The step that was just added here: the keyboard goes to its name.
  const [added, setAdded] = useState<string | null>(null);
  const open = (id: string) => {
    setAdded(id);
    onOpen(id);
  };
  return (
    <div
      ref={keepKeyboard}
      {...savedAsTyped}
      tabIndex={-1}
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto px-4 pt-2 pb-5 outline-none"
      onBlur={store.leaveField}
    >
      {saved}
      {step ? (
        <ProjectContext value={projectId}>
          <StepProblems {...props} />
          <StepFields key={step.id} {...{ step, drawing, store }} added={added === step.id} />
          {answers}
          <StepOrder {...{ step, drawing, store }} onAdded={open} onRemoved={onClose} />
        </ProjectContext>
      ) : (
        <p className="text-sm text-muted-foreground">This step is not in the drawing any more.</p>
      )}
    </div>
  );
}

const titleOf = (workflow: Workflow, drawing: Drawing, stepId: string) =>
  stepName(filledLabels(workflow, drawing.values), stepId) || "A step without a name";

/** What a click on a card opens while a drawing can be changed: its fields, and where it stands. */
export function StepForm(props: FormProps) {
  const { stepId, drawing, onClose } = props;
  const step = drawing.workflow.steps.find((one) => one.id === stepId);
  return (
    <SidePanel
      mark={step ? <StepMark agent={"agent" in step ? step.agent : null} kind={step.kind} /> : null}
      title={titleOf(drawing.workflow, drawing, stepId)}
      about={step ? <NotStarted step={step} place={stepPlace(drawing.workflow, stepId)} /> : null}
      onClose={onClose}
    >
      <Fields {...props} step={step} />
    </SidePanel>
  );
}
