import type { Step } from "@combraton/drawing";
import { type ReactNode, useState } from "react";

import { ReadOrChange } from "../again/read-step.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import { BriefField, FilesLine, GivesLine, WhoFields } from "./agent-fields.tsx";
import { AnswerFields } from "./answer-fields.tsx";
import { CommandField } from "./command-field.tsx";
import type { Drawing } from "./drawing-store.ts";
import { LoopFields, LoopLine } from "./loop-fields.tsx";
import { AfterLine, NextLine } from "./step-order.tsx";
import type { Changes } from "./store-state.ts";
import { useTextOfStep } from "./use-text-of-step.ts";

interface FieldsProps {
  readonly step: Step;
  readonly drawing: Drawing;
  readonly store: Changes;
}

/** The name of the step. With the keyboard it is chosen as a whole: the first letter takes its place. */
export function NameField({
  step,
  store,
  takesKeyboard,
  onDone,
}: Pick<FieldsProps, "step" | "store"> & {
  readonly takesKeyboard: boolean;
  readonly onDone: () => void;
}) {
  const type = useTextOfStep(store, step.id);
  const [begin] = useState(() => (node: HTMLInputElement | null) => {
    if (!takesKeyboard) return;
    node?.focus();
    node?.select();
  });
  return (
    <Field label="Name">
      <input
        ref={begin}
        value={step.name}
        onChange={(event) => {
          const name = event.target.value;
          type("name", (now) => ({ ...now, name }));
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) onDone();
        }}
        className={fieldLook}
      />
    </Field>
  );
}

// What is wrong is shown at the top. The line that can mend it opens.
const rulesOf = { after: [3, 4, 8], loop: [6, 7] };

/** The fields of one step: first what it does, then in closed lines everything else that is set. */
export function StepFields({
  broken,
  help,
  answers,
  ...props
}: FieldsProps & {
  /** What is wrong here, and who mends it. It stands right over the text that it is mostly about. */
  readonly help: ReactNode;
  /** The numbers of the rules that must be mended at this step. */
  readonly broken: readonly number[];
  /** The person's answers that this step needs. */
  readonly answers: ReactNode;
}) {
  const { step, drawing, store } = props;
  const isWrong = (line: keyof typeof rulesOf) => rulesOf[line].some((one) => broken.includes(one));
  const after = <AfterLine {...props} isWrong={isWrong("after")} />;
  if (step.kind === "agent" || step.kind === "review") {
    return (
      <>
        <WhoFields step={step} store={store} />
        {help}
        <ReadOrChange stepId={step.id} field={<BriefField step={step} store={store} />} />
        {answers}
        <div className="border-b">
          <GivesLine step={step} store={store} />
          <FilesLine step={step} store={store} />
          {after}
          <LoopLine {...props} isWrong={isWrong("loop")} />
        </div>
      </>
    );
  }
  return (
    <>
      {help}
      {step.kind === "check" ? (
        <CommandField {...{ step, drawing, store }} />
      ) : (
        <AnswerFields step={step} store={store} />
      )}
      {answers}
      <LoopFields {...props} />
      <div className="border-b">
        {after}
        <NextLine step={step} drawing={drawing} />
      </div>
    </>
  );
}
