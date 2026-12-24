import type { Template } from "@combraton/drawing";
import { useCallback } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { ModelSelect } from "../parts/model-select.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useAnswer } from "../use-answer.ts";
import { Pick, TemplateCards, TemplateForm } from "./template-choice.tsx";
import type { Start } from "./use-start.ts";

const drawerLook = "max-w-56 rounded-lg border border-input bg-popover px-2 py-1 text-sm";

// Who draws, and with which of its models.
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
  const chosen = start.from?.kind === "agent" ? start.from : null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <label className="flex items-center gap-2">
        Drawn by
        <select
          value={chosen?.agent ?? ""}
          onChange={(event) => {
            const agent = agents.find((one) => one.agent === event.target.value)?.agent;
            if (agent) start.setFrom({ kind: "agent", agent, model: null });
          }}
          className={drawerLook}
        >
          {agents.map(({ agent }) => (
            <option key={agent} value={agent}>
              {agentNames[agent]}
            </option>
          ))}
        </select>
      </label>
      {chosen ? (
        <label className="flex items-center gap-2">
          Model
          <ModelSelect
            agent={chosen.agent}
            model={chosen.model}
            onChange={(model) => start.setFrom({ ...chosen, model })}
            className={drawerLook}
          />
        </label>
      ) : null}
      <span className="text-xs text-muted-foreground">
        It draws the steps from your words. Nothing runs until you press Run.
      </span>
    </div>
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
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!empty && !start.sending) onDraw();
      }}
    >
      <TemplateForm
        template={template}
        values={values}
        onChange={(next) =>
          start.setFrom({ kind: "template", templateId: template.templateId, values: next })
        }
      />
      {/* It stays in sight however long the preview is. */}
      <div className="sticky -bottom-3 -mx-3 -mb-3 flex flex-wrap items-center gap-3 border-t bg-card p-3">
        <Button type="submit" look="main" disabled={empty || start.sending}>
          Show the drawing
        </Button>
        <span className="text-xs text-muted-foreground">
          {empty ? "Fill in every field first." : "Nothing runs until you press Run."}
        </span>
      </div>
    </form>
  );
}

// "An agent draws it", or one of the templates.
function Ways({
  start,
  templates,
  loading,
  goalSoFar,
}: {
  readonly start: Start;
  readonly templates: readonly Template[];
  readonly loading: boolean;
  readonly goalSoFar: () => string;
}) {
  const { agents } = useHost();
  const templateId = start.from?.kind === "template" ? start.from.templateId : null;
  const byAgent = () => {
    const agent = agents[0]?.agent;
    if (agent) start.setFrom({ kind: "agent", agent, model: null });
  };
  // The message box goes away, so what stands in it moves to the first question.
  const pick = (id: string) => {
    const typed = start.typedFor(id);
    const [first] = templates.find((one) => one.templateId === id)?.workflow.blanks ?? [];
    const goal = goalSoFar().trim();
    const values = first && goal && !typed[first.id] ? { ...typed, [first.id]: goal } : typed;
    start.setFrom({ kind: "template", templateId: id, values });
  };
  return (
    <fieldset className="flex flex-wrap items-stretch gap-2">
      <legend className="mb-1.5 text-sm font-semibold">How should it be drawn?</legend>
      <Pick checked={templateId === null} title="An agent draws it" onPick={byAgent}>
        {templateId === null ? (
          <span className="text-xs text-muted-foreground">
            Write your goal in the box below and press Send.
          </span>
        ) : null}
      </Pick>
      <TemplateCards templates={templates} chosenId={templateId} onPick={pick} />
      {loading ? (
        <p role="status" className="self-center text-sm text-muted-foreground">
          Loading the templates…
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * Above the message box: who draws, or which template to use. While a template is chosen the app
 * hides the box, because its questions take the place of a goal.
 */
export function StartPanel({
  projectId,
  start,
  onDraw,
  goalSoFar = () => "",
}: {
  readonly projectId: string;
  readonly start: Start;
  /** The same as Send in the box. */
  readonly onDraw: () => void;
  /** What stands in the message box now, where there is one. */
  readonly goalSoFar?: () => string;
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
      className="mb-2 flex max-h-[60vh] flex-col gap-3 overflow-auto rounded-xl border bg-card p-3 text-card-foreground"
    >
      {template ? null : <AgentChoice start={start} />}
      <Ways
        start={start}
        templates={templates}
        loading={value === null && problem === null}
        goalSoFar={goalSoFar}
      />
      {problem ? <ProblemNote problem={problem} /> : null}
      {template ? (
        <Chosen key={template.templateId} start={start} template={template} onDraw={onDraw} />
      ) : null}
      {start.sending ? <p role="status">Sending your goal…</p> : null}
      {start.problem === null ? null : <ProblemNote problem={start.problem} />}
    </section>
  );
}
