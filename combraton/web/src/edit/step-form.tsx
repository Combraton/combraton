// The panel with the fields of one step, for a draft and for a template.
import type { Problem, Step, Workflow } from "@combraton/drawing";
import { type ReactNode, useEffect, useState } from "react";

import { filledLabels } from "../drawing/words.ts";
import { stepPlace } from "../frame/head-words.ts";
import { ProjectContext } from "../host.ts";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { StateWord } from "../parts/state-word.tsx";
import { StepMark } from "../parts/step-mark.tsx";
import { savedAsTyped } from "../work/keeps-words.ts";
import { stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { problemKey } from "./checks.ts";
import type { Drawing } from "./drawing-store.ts";
import { forgetAdded, isAdded, tellAdded } from "./just-added.ts";
import { FixButton } from "./problem-list.tsx";
import { NameField, StepFields } from "./step-fields.tsx";
import { AddAfter, StepMenu } from "./step-order.tsx";
import type { Changes } from "./store-state.ts";

interface FormProps {
  /** Its models are offered for a step. */
  readonly projectId: string;
  /** The work it is a step of. A template has none. */
  readonly workId: string | null;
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
  store,
  problems,
}: Pick<FormProps, "drawing" | "store" | "problems">) {
  const sorted = problems.toSorted((one, other) => other.level.localeCompare(one.level));
  return sorted.map((problem) => (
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

// Where the step stands, and in one word what it still needs.
function About({
  step,
  problems,
  place,
  isTemplate,
}: {
  readonly step: Step;
  /** What must be mended here before a run. */
  readonly problems: readonly Problem[];
  readonly place: string | null;
  readonly isTemplate: boolean;
}) {
  const needsWords = problems.some(({ rule }) => rule === 1);
  const words = step.kind === "check" ? "Needs a command" : "Needs words";
  return (
    <p className="flex flex-wrap items-center gap-x-1.5">
      {problems.length > 0 ? (
        <>
          <StateWord word={needsWords ? words : "Needs a fix"} tone="needsYou" />
          <span aria-hidden>·</span>
        </>
      ) : null}
      {place === null ? null : (
        <>
          <span>{place}</span>
          <span aria-hidden>·</span>
        </>
      )}
      <span>{isTemplate ? "Template" : "Draft"}</span>
    </p>
  );
}

const titleOf = (workflow: Workflow, drawing: Drawing, stepId: string) =>
  stepName(filledLabels(workflow, drawing.values), stepId) || "A step without a name";

/** Why the name is a field: it is wrong, or the person asked for it so many times. `null` it is none. */
type Naming = "wrong" | number | null;

// Its name is a field only for a step that was just added, after "Rename", and where it is wrong. The
// last one leaves the keyboard where it is.
function useNaming({ workId, stepId }: FormProps, isWrong: boolean) {
  const [naming, setNaming] = useState<Naming>(() => (isAdded(workId, stepId) ? 0 : null));
  useEffect(forgetAdded, []);
  if (isWrong && naming === null) setNaming("wrong");
  return {
    naming,
    rename: () => setNaming((now) => (typeof now === "number" ? now + 1 : 0)),
    endNaming: () => setNaming(null),
  };
}

const isAboutName = (step: Step | undefined, { rule }: Problem) =>
  rule === 2 || (rule === 1 && step?.name.trim() === "");

// What is wrong with the step, and everything that can be set.
function Fields({
  step,
  naming,
  endNaming,
  ...props
}: FormProps &
  Pick<ReturnType<typeof useNaming>, "naming" | "endNaming"> & { readonly step: Step }) {
  const { projectId, workId, drawing, store, problems, answers, onOpen } = props;
  const added = (id: string) => {
    tellAdded(workId, id);
    onOpen(id);
  };
  const broken = problems.filter(({ level }) => level === "mustFix").map(({ rule }) => rule);
  return (
    <ProjectContext value={projectId}>
      <StepProblems {...{ drawing, store, problems }} />
      {naming === null ? null : (
        <NameField
          key={naming}
          {...{ step, store }}
          takesKeyboard={naming !== "wrong"}
          onDone={endNaming}
        />
      )}
      <StepFields {...{ step, drawing, store, answers, broken }} />
      <AddAfter {...{ step, drawing, store }} onAdded={added} />
    </ProjectContext>
  );
}

function OneStep(props: FormProps) {
  const { workId, stepId, drawing, store, saved, onClose } = props;
  const step = drawing.workflow.steps.find((one) => one.id === stepId);
  const problems = props.problems.filter((problem) => problem.stepId === stepId);
  const wrong = problems.filter(({ level }) => level === "mustFix");
  const { rename, ...name } = useNaming(
    props,
    wrong.some((problem) => isAboutName(step, problem)),
  );
  const place = stepPlace(drawing.workflow, stepId);
  const isTemplate = workId === null;
  return (
    <SidePanel
      mark={step ? <StepMark agent={"agent" in step ? step.agent : null} kind={step.kind} /> : null}
      title={titleOf(drawing.workflow, drawing, stepId)}
      about={step ? <About {...{ step, place, isTemplate }} problems={wrong} /> : null}
      actions={
        step ? (
          <StepMenu {...{ step, drawing, store }} onRename={rename} onRemoved={onClose} />
        ) : null
      }
      onClose={onClose}
    >
      <div
        ref={keepKeyboard}
        {...savedAsTyped}
        tabIndex={-1}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto px-4 pt-2 pb-5 outline-none"
        onBlur={store.leaveField}
      >
        {saved}
        {step ? (
          <Fields {...props} {...name} step={step} problems={problems} />
        ) : (
          <p className="text-sm text-muted-foreground">This step is not in the drawing any more.</p>
        )}
      </div>
    </SidePanel>
  );
}

/** What a click on a card opens while a drawing can be changed: its fields, and where it stands. */
export const StepForm = (props: FormProps) => <OneStep key={props.stepId} {...props} />;
