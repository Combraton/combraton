import type { Template } from "@combraton/drawing";

import { filled } from "../drawing/words.ts";
import { agentNames } from "../parts/agent-mark.tsx";

/** A radio button that looks like a small card. */
export function Pick({
  checked,
  title,
  onPick,
}: {
  readonly checked: boolean;
  readonly title: string;
  readonly onPick: () => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm font-medium has-checked:border-primary has-checked:bg-primary/8 has-focus-visible:ring-2 has-focus-visible:ring-ring">
      <input
        type="radio"
        name="how-to-draw"
        className="sr-only"
        checked={checked}
        onChange={onPick}
      />
      {title}
    </label>
  );
}

// The steps of a template in their order, with who does each.
function Outline({ template }: { readonly template: Template }) {
  const who = (step: Template["workflow"]["steps"][number]) =>
    step.kind === "check" ? "a command" : step.kind === "question" ? "you" : agentNames[step.agent];
  return (
    <ol aria-label="Its steps" className="flex list-decimal flex-col gap-0.5 ps-5 text-sm">
      {template.workflow.steps.map((step) => (
        <li key={step.id}>
          {step.name} <span className="text-xs text-muted-foreground">({who(step)})</span>
        </li>
      ))}
    </ol>
  );
}

/** What a chosen template asks for and does, with its blanks to fill in. */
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
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">Use it when: {workflow.useWhen}</p>
      {workflow.blanks.map((blank) => (
        <label key={blank.id} className="flex flex-col gap-1 text-sm font-medium">
          {blank.ask}
          <input
            value={values[blank.id] ?? ""}
            placeholder={`For example: ${blank.example}`}
            onChange={(event) => onChange({ ...values, [blank.id]: event.target.value })}
            className="rounded-lg border border-input bg-popover px-2.5 py-1.5 text-sm font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </label>
      ))}
      <p className="text-sm">{filled(workflow.summary, workflow, values)}</p>
      <Outline template={template} />
    </div>
  );
}
