import type { Template } from "@combraton/drawing";
import { PencilIcon } from "lucide-react";
import type { ReactNode } from "react";

import { filled } from "../drawing/words.ts";
import { CommandList } from "../parts/command-list.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import { StepsPicture } from "../parts/steps-picture.tsx";
import { whoDoes } from "../parts/who-does.ts";

// A radio button that looks like a card: a small picture, and the name below it.
function Way({
  checked,
  title,
  onPick,
  children,
}: {
  readonly checked: boolean;
  readonly title: string;
  readonly onPick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <label className="relative flex cursor-pointer flex-col rounded-[11px] border bg-card p-1.5 pb-2 hover:border-line-strong has-checked:border-primary has-checked:ring-3 has-checked:ring-primary/14 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
      <input
        type="radio"
        name="how-to-draw"
        className="sr-only"
        checked={checked}
        onChange={onPick}
      />
      <span className="flex h-16 shrink-0 items-center justify-center group-data-low/panel:hidden">
        {children}
      </span>
      <span className="m-auto pt-1 text-center text-[0.8125rem] leading-tight font-bold wrap-anywhere">
        {title}
      </span>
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
  return (
    <ol aria-label="Its steps" className="flex list-decimal flex-col gap-0.5 ps-5 text-sm">
      {workflow.steps.map((step) => (
        <li key={step.id} className="wrap-anywhere">
          {filled(step.name, workflow, values)}{" "}
          <span className="text-xs text-muted-foreground">({whoDoes(step)})</span>
        </li>
      ))}
    </ol>
  );
}

/** What a template does with the answers so far: every command first, then the story and its steps. */
function TemplatePreview({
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
      <p className="text-sm text-muted-foreground">{workflow.useWhen}</p>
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
 * The ways to a drawing, side by side: an agent first, then every template. What does not fit is
 * reached by scrolling sideways, and the arrow keys bring it into sight. A low panel shows names only.
 */
export function WayCards({
  templates,
  chosenId,
  onAgent,
  onTemplate,
}: {
  readonly templates: readonly Template[];
  /** `null` while an agent draws. */
  readonly chosenId: string | null;
  readonly onAgent: () => void;
  readonly onTemplate: (templateId: string) => void;
}) {
  return (
    <div className="-mx-3.5 grid auto-cols-[minmax(8.375rem,1fr)] grid-flow-col gap-2 overflow-x-auto px-3.5 py-1">
      <Way checked={chosenId === null} title="Draw it for me" onPick={onAgent}>
        <PencilIcon aria-hidden className="size-7.5 text-primary" />
      </Way>
      {templates.map(({ templateId, workflow }) => (
        <Way
          key={templateId}
          checked={templateId === chosenId}
          title={workflow.name}
          onPick={() => onTemplate(templateId)}
        >
          <StepsPicture workflow={workflow} />
        </Way>
      ))}
    </div>
  );
}
