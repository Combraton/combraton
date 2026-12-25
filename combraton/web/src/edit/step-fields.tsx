import type { Step } from "@combraton/drawing";
import { useId, useState } from "react";

import { filled } from "../drawing/words.ts";
import { Field, fieldLook } from "../parts/field.tsx";
import { AgentFields } from "./agent-fields.tsx";
import { AnswerFields } from "./answer-fields.tsx";
import type { Drawing } from "./drawing-store.ts";
import type { Changes } from "./store-state.ts";
import { useTextOfStep } from "./use-text-of-step.ts";

function CommandField({
  step,
  drawing,
  store,
}: {
  readonly step: Extract<Step, { kind: "check" }>;
  readonly drawing: Drawing;
  readonly store: Changes;
}) {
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
      {whole === step.command || Object.keys(drawing.values).length === 0 ? null : (
        <p className="text-xs">
          With your answers it runs:{" "}
          <code className="font-mono wrap-anywhere whitespace-pre-wrap">{whole}</code>
        </p>
      )}
    </>
  );
}

/** The fields of one step, for what its kind has to say. */
export function StepFields({
  step,
  drawing,
  store,
  added,
}: {
  readonly step: Step;
  readonly drawing: Drawing;
  readonly store: Changes;
  /** It was just added: the person goes on with its name. */
  readonly added: boolean;
}) {
  const type = useTextOfStep(store, step.id);
  const [name] = useState(() => (added ? (node: HTMLInputElement | null) => node?.focus() : null));
  return (
    <div className="flex flex-col gap-4">
      <Field label="Name">
        <input
          ref={name}
          data-step-name={step.id}
          value={step.name}
          onChange={(event) => {
            const name = event.target.value;
            type("name", (now) => ({ ...now, name }));
          }}
          className={fieldLook}
        />
      </Field>
      {step.kind === "check" ? (
        <CommandField step={step} drawing={drawing} store={store} />
      ) : step.kind === "question" ? (
        <AnswerFields step={step} store={store} />
      ) : (
        <AgentFields step={step} store={store} />
      )}
    </div>
  );
}
