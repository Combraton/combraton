import type { Template } from "@combraton/drawing";
import { useCallback } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useAnswer } from "../use-answer.ts";
import { Pick, TemplateForm } from "./template-choice.tsx";
import type { Start } from "./use-start.ts";

function AgentChoice({ start }: { readonly start: Start }) {
  const { agents, openAgentSettings } = useHost();
  if (agents.length === 0) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm">
        No agent is ready to draw.
        <Button size="small" onClick={openAgentSettings}>
          Sign in to one
        </Button>
      </p>
    );
  }
  const chosen = start.from?.kind === "agent" ? start.from.agent : null;
  return (
    <label className="flex items-center gap-2 text-sm">
      Drawn by
      <select
        value={chosen ?? ""}
        onChange={(event) => {
          const agent = agents.find((one) => one.agent === event.target.value)?.agent;
          if (agent) start.setFrom({ kind: "agent", agent, model: null });
        }}
        className="rounded-lg border border-input bg-popover px-2 py-1 text-sm"
      >
        {agents.map(({ agent }) => (
          <option key={agent} value={agent}>
            {agentNames[agent]}
          </option>
        ))}
      </select>
    </label>
  );
}

function Chosen({
  start,
  template,
  onDraw,
}: {
  readonly start: Start;
  readonly template: Template;
  readonly onDraw: () => void;
}) {
  const values = start.from?.kind === "template" ? start.from.values : {};
  const empty = template.workflow.blanks.some((blank) => !values[blank.id]?.trim());
  return (
    <>
      <TemplateForm
        template={template}
        values={values}
        onChange={(next) =>
          start.setFrom({ kind: "template", templateId: template.templateId, values: next })
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button look="main" disabled={empty || start.sending} onClick={onDraw}>
          Show the drawing
        </Button>
        <span className="text-xs text-muted-foreground">Nothing runs until you press Run.</span>
      </div>
    </>
  );
}

// "An agent draws it", or one of the templates.
function Ways({
  start,
  templates,
}: {
  readonly start: Start;
  readonly templates: readonly Template[];
}) {
  const { agents } = useHost();
  const templateId = start.from?.kind === "template" ? start.from.templateId : null;
  const byAgent = () => {
    const agent = agents[0]?.agent;
    if (agent) start.setFrom({ kind: "agent", agent, model: null });
  };
  return (
    <fieldset className="flex flex-wrap gap-1.5">
      <legend className="mb-1.5 text-sm font-semibold">How should it be drawn?</legend>
      <Pick checked={templateId === null} title="An agent draws it" onPick={byAgent} />
      {templates.map((one) => (
        <Pick
          key={one.templateId}
          checked={one.templateId === templateId}
          title={one.workflow.name}
          onPick={() => {
            const { templateId } = one;
            start.setFrom({ kind: "template", templateId, values: start.typedFor(templateId) });
          }}
        />
      ))}
    </fieldset>
  );
}

/** Above the message box: who draws, or which template to use. */
export function StartPanel({
  projectId,
  start,
  onDraw,
}: {
  readonly projectId: string;
  readonly start: Start;
  /** The same as Send in the box. The box cannot send while it is empty, as for a template. */
  readonly onDraw: () => void;
}) {
  const { listTemplates } = useCalls();
  const ask = useCallback(() => listTemplates({ projectId }), [listTemplates, projectId]);
  const { value, problem } = useAnswer(ask);
  const templates = value?.templates ?? [];
  const templateId = start.from?.kind === "template" ? start.from.templateId : null;
  const template = templates.find((one) => one.templateId === templateId);
  return (
    <section
      aria-label="New workflow"
      className="mb-2 flex max-h-[60vh] flex-col gap-2 overflow-auto rounded-xl border bg-card p-3 text-card-foreground"
    >
      <Ways start={start} templates={templates} />
      {problem ? <ProblemNote problem={problem} /> : null}
      {template ? (
        <Chosen start={start} template={template} onDraw={onDraw} />
      ) : (
        <AgentChoice start={start} />
      )}
      {start.sending ? <p role="status">Sending your goal…</p> : null}
      {start.problem === null ? null : <ProblemNote problem={start.problem} />}
    </section>
  );
}
