import type { AgentStep, ReviewStep, Step } from "@combraton/drawing";

import { useHost } from "../host.ts";
import { AgentMark, agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { Field, fieldLook, fieldName } from "../parts/field.tsx";
import { ModelSelect } from "../parts/model-select.tsx";
import type { DrawingStore } from "./drawing-store.ts";
import { useTextOfStep } from "./use-text-of-step.ts";

type Worked = AgentStep | ReviewStep;

const isWorked = (step: Step): step is Worked => step.kind === "agent" || step.kind === "review";

type Change = (field: string, next: (now: Worked) => Worked) => void;

// Only agents that are ready can be picked. The one the step has stays, and says that it is not.
function AgentChoice({ step, change }: { readonly step: Worked; readonly change: Change }) {
  const ready = useHost().agents.map(({ agent }) => agent);
  const shown = ready.includes(step.agent) ? ready : [step.agent, ...ready];
  return (
    <fieldset className="flex flex-wrap gap-1.5">
      <legend className={`mb-1.5 ${fieldName}`}>Agent</legend>
      {shown.map((agent) => (
        <Button
          key={agent}
          aria-pressed={agent === step.agent}
          className="ps-2.5 aria-pressed:border-primary/60 aria-pressed:bg-primary/10"
          onClick={() => {
            // A model belongs to its agent.
            if (agent === step.agent) return;
            change(`agent ${agent}`, ({ model: _, ...now }) => ({ ...now, agent }));
          }}
        >
          <AgentMark agent={agent} named />
          {agentNames[agent]}
          {ready.includes(agent) ? null : " (not ready)"}
        </Button>
      ))}
    </fieldset>
  );
}

function ModelField({ step, change }: { readonly step: Worked; readonly change: Change }) {
  return (
    <Field label="Model">
      <ModelSelect
        agent={step.agent}
        model={step.model ?? null}
        onChange={(model) =>
          change(`model ${model}`, ({ model: _, ...now }) => (model ? { ...now, model } : now))
        }
        className={fieldLook}
      />
    </Field>
  );
}

function WhoDoesIt({ step, store }: { readonly step: Worked; readonly store: DrawingStore }) {
  const type = useTextOfStep(store, step.id);
  const change: Change = (field, next) => type(field, (now) => (isWorked(now) ? next(now) : now));
  return (
    <>
      <AgentChoice step={step} change={change} />
      <ModelField step={step} change={change} />
    </>
  );
}

/** Who does the step, what it is asked to do, and what it hands on. */
export function AgentFields({
  step,
  store,
}: {
  readonly step: Worked;
  readonly store: DrawingStore;
}) {
  const type = useTextOfStep(store, step.id);
  const text = (field: "brief" | "gives", value: string) =>
    type(field, (now) => (isWorked(now) ? { ...now, [field]: value } : now));
  return (
    <>
      <WhoDoesIt step={step} store={store} />
      <Field label="What it is told">
        <textarea
          rows={4}
          value={step.brief}
          onChange={(event) => text("brief", event.target.value)}
          className={`${fieldLook} field-sizing-content max-h-64`}
        />
      </Field>
      <Field label="What it hands on, in a few words">
        <input
          value={step.gives}
          onChange={(event) => text("gives", event.target.value)}
          className={fieldLook}
        />
      </Field>
      {step.kind === "agent" ? (
        <Field label="Files">
          <select
            value={step.files}
            onChange={(event) => {
              const files = event.target.value === "reads" ? "reads" : "changes";
              type(`files ${files}`, (now) => (now.kind === "agent" ? { ...now, files } : now));
            }}
            className={fieldLook}
          >
            <option value="changes">It may change files</option>
            <option value="reads">It only reads files</option>
          </select>
        </Field>
      ) : (
        <p className="text-xs text-muted-foreground">A review only reads files.</p>
      )}
    </>
  );
}
