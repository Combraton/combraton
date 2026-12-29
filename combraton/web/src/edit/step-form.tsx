// The panel with the fields of one step, for a draft and for a template.
import type { Problem, Step, Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { type ReactNode, useEffect, useState } from "react";

import { filledLabels } from "../drawing/words.ts";
import { stepPlace } from "../frame/head-words.ts";
import { ProjectContext } from "../host.ts";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { type StateLook, StateWord } from "../parts/state-word.tsx";
import { StepMark } from "../parts/step-mark.tsx";
import { savedAsTyped } from "../work/keeps-words.ts";
import { stepName } from "../work/reading.ts";
import { SidePanel } from "../work/side-panel.tsx";
import { CommandTurn } from "./command-turn.tsx";
import type { Drawing } from "./drawing-store.ts";
import { forgetAdded, isAdded, tellAdded } from "./just-added.ts";
import { NameField, StepFields } from "./step-fields.tsx";
import { StepHelp } from "./step-help.tsx";
import { StepMenu } from "./step-order.tsx";
import type { Changes } from "./store-state.ts";
import { writingAt } from "./writing.ts";

interface FormProps {
  /** Its models are offered for a step. */
  readonly projectId: string;
  /** The work it is a step of. A template has none. */
  readonly work: WorkView | null;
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

// What the step still needs, in a word or two.
function needOf(step: Step, problems: readonly Problem[], isWriting: boolean): StateLook | null {
  if (isWriting) return { word: "Being written", tone: "working" };
  if (problems.length === 0) return null;
  const words = step.kind === "check" ? "Needs a command" : "Needs words";
  const word = problems.some(({ rule }) => rule === 1) ? words : "Needs a fix";
  return { word, tone: "needsYou" };
}

// Where the step stands, and what it still needs. No agent has its mark on a check, so a word says it.
function About({
  work,
  drawing: { workflow },
  step,
  wrong,
}: Pick<FormProps, "work" | "drawing"> & {
  readonly step: Step;
  /** What keeps it from running. */
  readonly wrong: readonly Problem[];
}) {
  const need = needOf(step, wrong, work !== null && writingAt(work, step)?.state === "writing");
  const place = stepPlace(workflow, step.id);
  return (
    <p className="flex flex-wrap items-center gap-x-1.5">
      {need !== null ? (
        <>
          <StateWord {...need} />
          <span aria-hidden>·</span>
        </>
      ) : null}
      {step.kind === "check" ? (
        <>
          <span>Check</span>
          <span aria-hidden>·</span>
        </>
      ) : null}
      {place === null ? null : (
        <>
          <span>{place}</span>
          <span aria-hidden>·</span>
        </>
      )}
      <span>{work === null ? "Template" : "Draft"}</span>
    </p>
  );
}

const titleOf = (workflow: Workflow, drawing: Drawing, stepId: string) =>
  stepName(filledLabels(workflow, drawing.values), stepId) || "A step without a name";

/** Why the name is a field: it is wrong, or the person asked for it so many times. `null` it is none. */
type Naming = "wrong" | number | null;

// Its name is a field only for a step that was just added, after "Rename", and where it is wrong. The
// last one leaves the keyboard where it is.
function useNaming({ work, stepId }: FormProps, isWrong: boolean) {
  const [naming, setNaming] = useState<Naming>(() =>
    isAdded(work?.workId ?? null, stepId) ? 0 : null,
  );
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
  const { projectId, work, drawing, store, problems, answers } = props;
  const broken = problems.filter(({ level }) => level === "mustFix").map(({ rule }) => rule);
  const help = <StepHelp {...{ work, step, drawing, store, problems }} />;
  return (
    <ProjectContext value={projectId}>
      {naming === null ? null : (
        <NameField
          key={naming}
          {...{ step, store }}
          takesKeyboard={naming !== "wrong"}
          onDone={endNaming}
        />
      )}
      <StepFields {...{ step, drawing, store, answers, broken, help }} />
    </ProjectContext>
  );
}

function OneStep(props: FormProps) {
  const { work, stepId, drawing, store, saved, onOpen, onClose } = props;
  const step = drawing.workflow.steps.find((one) => one.id === stepId);
  const problems = props.problems.filter((problem) => problem.stepId === stepId);
  const wrong = problems.filter(({ level }) => level === "mustFix");
  const { rename, ...name } = useNaming(
    props,
    wrong.some((problem) => isAboutName(step, problem)),
  );
  const onAdded = (id: string) => {
    tellAdded(work?.workId ?? null, id);
    onOpen(id);
  };
  return (
    <SidePanel
      mark={step ? <StepMark agent={"agent" in step ? step.agent : null} kind={step.kind} /> : null}
      title={titleOf(drawing.workflow, drawing, stepId)}
      about={step ? <About {...{ work, drawing, step, wrong }} /> : null}
      actions={
        step ? (
          <StepMenu {...{ step, drawing, store, onAdded }} onRename={rename} onRemoved={onClose} />
        ) : null
      }
      onClose={onClose}
    >
      <CommandTurn workflow={drawing.workflow} stepId={stepId} onOpen={onOpen} />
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
