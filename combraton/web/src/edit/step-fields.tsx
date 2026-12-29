import type { Step } from "@combraton/drawing";
import { type ReactNode, useId, useState } from "react";

import { filled } from "../drawing/words.ts";
import { CommandBox } from "../parts/command-box.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import { BriefField, FilesLine, GivesLine, WhoFields } from "./agent-fields.tsx";
import { AnswerFields } from "./answer-fields.tsx";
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

function CommandField({
  step,
  drawing,
  store,
}: FieldsProps & { readonly step: Extract<Step, { kind: "check" }> }) {
  const type = useTextOfStep(store, step.id);
  const about = useId();
  const whole = filled(step.command, drawing.workflow, drawing.values);
  return (
    <>
      <Field label="Command that must pass">
        <textarea
          aria-describedby={about}
          rows={2}
          value={step.command}
          spellCheck={false}
          onChange={(event) => {
            const command = event.target.value;
            type("command", (now) => (now.kind === "check" ? { ...now, command } : now));
          }}
          className={`${fieldLook} field-sizing-content font-mono text-xs`}
        />
      </Field>
      <p id={about} className="-mt-2.5 text-xs text-muted-foreground">
        It runs on your computer. It passes only if the command exits with 0. No agent judges it.
      </p>
      {whole.trim() === "" ? null : (
        // Read here it counts for Run. In the field it does not: there it can scroll, and be half typed.
        <div data-command={step.id} className="flex flex-col gap-1 text-xs">
          <p className="font-semibold">
            {whole === step.command ? "This runs" : "With your answers it runs"}
          </p>
          <CommandBox>{whole}</CommandBox>
        </div>
      )}
    </>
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
        <BriefField step={step} store={store} />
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
