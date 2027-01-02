import type { Template } from "@combraton/drawing";
import { type ComponentProps, useCallback, useEffect, useId, useRef } from "react";

import { useCalls } from "../calls.ts";
import { ProjectContext, useHost } from "../host.ts";
import { AgentOptions } from "../parts/agent-options.tsx";
import { Button } from "../parts/button.tsx";
import { scrollIntoSight } from "../parts/into-sight.ts";
import { keepClear } from "../parts/keep-clear.ts";
import { ModelPicker } from "../parts/model-picker.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { FolderNote } from "../setup/folder-note.tsx";
import { useAnswer } from "../use-answer.ts";
import { roomOverMessage } from "./start-head.tsx";
import { TakesPlace } from "./takes-place.tsx";
import { TemplateForm, WayCards } from "./template-choice.tsx";
import { useLowPanel } from "./use-low-panel.ts";
import type { Start } from "./use-start.ts";

const drawerLook =
  "max-w-56 min-h-7 rounded-md border border-transparent bg-transparent px-1 text-[0.8125rem] font-medium text-foreground hover:border-input focus-visible:border-input";

// Who draws, and with which of its models: a quiet line, as the usual one is right most of the time.
function AgentChoice({ start }: { readonly start: Start }) {
  const { agents, openAgentSettings } = useHost();
  const modelId = useId();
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
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[0.8125rem] text-muted-foreground">
      <label className="flex items-center gap-1">
        Drawn by
        <select
          value={chosen?.agent ?? ""}
          onChange={(event) => {
            const agent = agents.find((one) => one.agent === event.target.value)?.agent;
            if (agent) start.setFrom({ kind: "agent", agent, model: null });
          }}
          className={drawerLook}
        >
          <AgentOptions chosen={chosen?.agent ?? null} />
        </select>
      </label>
      {chosen ? (
        <span className="flex min-w-0 items-center gap-1">
          <span id={modelId}>Model</span>
          <ModelPicker
            agent={chosen.agent}
            model={chosen.model}
            onChange={(model) => start.setFrom({ ...chosen, model })}
            className={drawerLook}
            labelledBy={modelId}
          />
        </span>
      ) : null}
    </div>
  );
}

// The sentence of "Draw it for me", or why the chosen agent cannot draw.
function ByAgent({ start, projectId }: { readonly start: Start; readonly projectId: string }) {
  const nobody = useHost().agents.length === 0;
  const says =
    start.sendOff ??
    "Write your goal below. The agent draws the steps from it and from your rules for drawing.";
  return (
    <div className="flex flex-col gap-0.5">
      {/* A goal that nobody can draw is not asked for. */}
      {nobody && start.sendOff === null ? null : (
        <p role="status" className="text-[0.8125rem] text-muted-foreground">
          {says}
        </p>
      )}
      <ProjectContext value={projectId}>
        <AgentChoice start={start} />
      </ProjectContext>
    </div>
  );
}

// It stays in sight however long the preview is.
function ChosenFoot({
  empty,
  sending,
  onCancel,
}: {
  /** A field has no answer yet. */
  readonly empty: boolean;
  readonly sending: boolean;
  readonly onCancel: () => void;
}) {
  return (
    <div
      ref={keepClear}
      className="sticky -bottom-3.5 -mx-3.5 -mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t bg-card px-3.5 py-2.5"
    >
      <Button look="quiet" onClick={onCancel}>
        Cancel the template
      </Button>
      <div className="ms-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
        <span className="text-xs text-muted-foreground">
          {empty ? "Fill in every field first." : "Nothing runs until you press Run."}
        </span>
        <Button type="submit" look="main" disabled={empty || sending}>
          Show the drawing
        </Button>
      </div>
    </div>
  );
}

function Chosen({
  start,
  template,
  onDraw,
  onCancel,
}: {
  readonly start: Start;
  readonly template: Template;
  readonly onDraw: () => void;
  readonly onCancel: () => void;
}) {
  const values = start.from?.kind === "template" ? start.from.values : {};
  const empty = template.workflow.blanks.some((blank) => !values[blank.id]?.trim());
  const form = useRef<HTMLFormElement>(null);
  // On a phone with large letters the first field is further down. Who goes through the names with
  // the keyboard is not scrolled away from them: Tab leads to the field.
  useEffect(() => {
    if (document.activeElement?.matches(":focus-visible")) return;
    scrollIntoSight(form.current?.querySelector("input"));
  }, []);
  return (
    <form
      ref={form}
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!empty && !start.sending) onDraw();
      }}
    >
      <p className="text-[0.8125rem] text-muted-foreground">
        <b className="font-semibold text-foreground wrap-anywhere">{template.workflow.name}</b> ·
        fill in the blanks, then you see the drawing.
      </p>
      <TemplateForm
        template={template}
        values={values}
        onChange={(next) =>
          start.setFrom({ kind: "template", templateId: template.templateId, values: next })
        }
      />
      <ChosenFoot {...{ empty, onCancel }} sending={start.sending} />
    </form>
  );
}

// "Draw it for me", or one of the templates.
function Ways({
  start,
  templates,
  loading,
  goalSoFar,
  onAgent,
}: {
  readonly start: Start;
  readonly templates: readonly Template[];
  readonly loading: boolean;
  readonly goalSoFar: () => string;
  readonly onAgent: () => void;
}) {
  // The message box goes away, so what stands in it moves to the first question.
  const pick = (id: string) => {
    const typed = start.typedFor(id);
    const [first] = templates.find((one) => one.templateId === id)?.workflow.blanks ?? [];
    const goal = goalSoFar().trim();
    const values = first && goal && !typed[first.id] ? { ...typed, [first.id]: goal } : typed;
    start.setFrom({ kind: "template", templateId: id, values });
  };
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="sr-only">How should it be drawn?</legend>
      <p className="text-[0.8125rem] text-muted-foreground group-data-low/panel:hidden">
        An agent draws the steps from your words. Or start from a template. Nothing runs until you
        press Run.
      </p>
      <WayCards
        templates={templates}
        chosenId={start.from?.kind === "template" ? start.from.templateId : null}
        onAgent={onAgent}
        onTemplate={pick}
      />
      {loading ? (
        <p role="status" className="text-[0.8125rem] text-muted-foreground">
          Loading the templates…
        </p>
      ) : null}
    </fieldset>
  );
}

function useTemplates(projectId: string) {
  const { listTemplates } = useCalls();
  const ask = useCallback(() => listTemplates({ projectId }), [listTemplates, projectId]);
  const { value, problem } = useAnswer(ask);
  const loading = value === null && problem === null;
  return { templates: value?.templates ?? null, loading, problem };
}

const fieldsOf = (templates: readonly Template[]) =>
  new Map(
    templates.map(({ templateId, workflow }) => [templateId, workflow.blanks.map(({ id }) => id)]),
  );

// The templates, and the chosen one. One can be removed while the person looks at another page.
function useChosen({ from, settle }: Start, projectId: string) {
  const { templates, loading, problem } = useTemplates(projectId);
  useEffect(() => {
    if (templates !== null) settle(fieldsOf(templates));
  }, [templates, settle]);
  const id = from?.kind === "template" ? from.templateId : null;
  const template = templates?.find((one) => one.templateId === id);
  return { templates: templates ?? [], loading, problem, isChosen: id !== null, template };
}

/**
 * The upper part of the frame of the message box: who draws, or which template to use. While a
 * template is chosen the app hides the box, because its questions take the place of a goal.
 */
export function StartPanel({
  projectId,
  start,
  onDraw,
  goalSoFar = () => "",
  takesPlace,
}: {
  readonly projectId: string;
  readonly start: Start;
  /** The same as Send in the box. */
  readonly onDraw: () => void;
  /** What stands in the message box now, where there is one. */
  readonly goalSoFar?: () => string;
  /** The old draft that the new drawing replaces, and what gives that up. */
  readonly takesPlace?: ComponentProps<typeof TakesPlace> | undefined;
}) {
  const { templates, loading, problem, isChosen, template } = useChosen(start, projectId);
  const panel = useRef<HTMLElement>(null);
  const isLow = useLowPanel(panel) && template !== undefined;
  const byAgent = () => start.setFrom(start.byAgent);
  // The button goes away with the template, so the keyboard goes to "Draw it for me".
  const cancel = () => {
    byAgent();
    panel.current?.querySelector("input")?.focus();
  };
  return (
    <section
      ref={panel}
      aria-label="New workflow"
      data-scrolls=""
      data-low={isLow ? "" : undefined}
      className={`group/panel flex flex-col gap-2 overflow-auto border border-(--box-edge,var(--border)) bg-card p-3.5 text-card-foreground ${template ? "max-h-[60vh] rounded-2xl shadow-raised" : `rounded-t-2xl border-b-0 pb-1.5 ${roomOverMessage}`}`}
    >
      {takesPlace ? <TakesPlace {...takesPlace} /> : null}
      {/* What Send was refused for stands at the end, and is mostly the same. */}
      {start.problem === null ? <FolderNote projectId={projectId} /> : null}
      <Ways {...{ start, templates, loading, goalSoFar }} onAgent={byAgent} />
      {problem ? <ProblemNote problem={problem} /> : null}
      {template ? (
        <Chosen key={template.templateId} {...{ start, template, onDraw }} onCancel={cancel} />
      ) : isChosen ? null : (
        <ByAgent start={start} projectId={projectId} />
      )}
      {start.sending ? <p role="status">Sending your goal…</p> : null}
      {start.problem === null ? null : <ProblemNote problem={start.problem} />}
    </section>
  );
}
