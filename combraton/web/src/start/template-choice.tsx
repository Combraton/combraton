import type { Template } from "@combraton/drawing";
import type { ReactNode } from "react";

import { filled } from "../drawing/words.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { CommandList } from "../parts/command-list.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import { StepsPicture } from "../parts/steps-picture.tsx";

/** A radio button that looks like a card. Without `children` it is as small as its name. */
export function Pick({
  checked,
  title,
  onPick,
  children,
}: {
  readonly checked: boolean;
  readonly title: string;
  readonly onPick: () => void;
  readonly children?: ReactNode;
}) {
  return (
    <label
      className={`flex cursor-pointer flex-col gap-1 rounded-lg border text-sm has-checked:border-primary has-checked:bg-primary/8 has-focus-visible:ring-2 has-focus-visible:ring-ring ${children ? "w-40 p-2" : "px-2.5 py-1.5"}`}
    >
      <input
        type="radio"
        name="how-to-draw"
        className="sr-only"
        checked={checked}
        onChange={onPick}
      />
      <span className="font-semibold wrap-anywhere">{title}</span>
      {children}
    </label>
  );
}

// The steps of a template in their order, with who does each.
function Outline({
  template,
  values,
}: {
  readonly template: Template;
  readonly values: Readonly<Record<string, string>>;
}) {
  const { workflow } = template;
  const who = (step: Template["workflow"]["steps"][number]) =>
    step.kind === "check" ? "a command" : step.kind === "question" ? "you" : agentNames[step.agent];
  return (
    <ol aria-label="Its steps" className="flex list-decimal flex-col gap-0.5 ps-5 text-sm">
      {workflow.steps.map((step) => (
        <li key={step.id} className="wrap-anywhere">
          {filled(step.name, workflow, values)}{" "}
          <span className="text-xs text-muted-foreground">({who(step)})</span>
        </li>
      ))}
    </ol>
  );
}

/** What a template does with the answers so far: every command first, then the story and its steps. */
export function TemplatePreview({
  template,
  values,
}: {
  readonly template: Template;
  readonly values: Readonly<Record<string, string>>;
}) {
  const { workflow } = template;
  return (
    <div className="flex flex-col gap-2">
      <CommandList workflow={workflow} values={values} />
      <p className="text-sm wrap-anywhere">{filled(workflow.summary, workflow, values)}</p>
      <Outline template={template} values={values} />
    </div>
  );
}

/** The blanks of a chosen template to fill in, and a preview that fills in while typing. */
export function TemplateForm({
  template,
  values,
  onChange,
}: {
  readonly template: Template;
  readonly values: Readonly<Record<string, string>>;
  readonly onChange: (values: Readonly<Record<string, string>>) => void;
}) {
  const { workflow } = template;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">Use it when: {workflow.useWhen}</p>
      {workflow.blanks.map((blank) => (
        <Field key={blank.id} label={blank.ask}>
          <input
            value={values[blank.id] ?? ""}
            placeholder={`For example: ${blank.example}`}
            onChange={(event) => onChange({ ...values, [blank.id]: event.target.value })}
            className={fieldLook}
          />
        </Field>
      ))}
      <TemplatePreview template={template} values={values} />
    </div>
  );
}

/**
 * The templates to choose from, each with what it is for and a small picture of its steps. Once one
 * is chosen they shrink to their names, to make room for its blanks.
 */
export function TemplateCards({
  templates,
  chosenId,
  onPick,
}: {
  readonly templates: readonly Template[];
  readonly chosenId: string | null;
  readonly onPick: (templateId: string) => void;
}) {
  return templates.map((one) => (
    <Pick
      key={one.templateId}
      checked={one.templateId === chosenId}
      title={one.workflow.name}
      onPick={() => onPick(one.templateId)}
    >
      {chosenId === null ? (
        <>
          <StepsPicture workflow={one.workflow} />
          <span className="line-clamp-3 text-xs font-normal text-muted-foreground">
            {one.workflow.useWhen}
          </span>
        </>
      ) : null}
    </Pick>
  ));
}
