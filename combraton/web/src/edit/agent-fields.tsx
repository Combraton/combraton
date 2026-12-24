import type { AgentStep, ReviewStep, Step } from "@combraton/drawing";

import { useHost } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import type { DrawingStore } from "./drawing-store.ts";
import { useTextOfStep } from "./use-text-of-step.ts";

type Worked = AgentStep | ReviewStep;

const isWorked = (step: Step): step is Worked => step.kind === "agent" || step.kind === "review";

type Change = (field: string, next: (now: Worked) => Worked) => void;

// Only agents that are ready can be picked. The one the step has stays, and says that it is not.
function AgentSelect({ step, change }: { readonly step: Worked; readonly change: Change }) {
  const ready = useHost().agents.map(({ agent }) => agent);
  return (
    <Field label="Agent">
      <select
        value={step.agent}
        onChange={(event) => {
          const agent = ready.find((one) => one === event.target.value);
          // A model belongs to its agent.
          if (agent) change(`agent ${agent}`, ({ model: _, ...now }) => ({ ...now, agent }));
        }}
        className={fieldLook}
      >
        {ready.includes(step.agent) ? null : (
          <option value={step.agent}>{agentNames[step.agent]} (not signed in)</option>
        )}
        {ready.map((agent) => (
          <option key={agent} value={agent}>
            {agentNames[agent]}
          </option>
        ))}
      </select>
    </Field>
  );
}

function ModelSelect({ step, change }: { readonly step: Worked; readonly change: Change }) {
  const models = useHost().agents.find(({ agent }) => agent === step.agent)?.models ?? [];
  return (
    <Field label="Model">
      <select
        value={step.model ?? ""}
        onChange={(event) => {
          const model = event.target.value;
          change(`model ${model}`, ({ model: _, ...now }) => (model ? { ...now, model } : now));
        }}
        className={fieldLook}
      >
        <option value="">The usual one</option>
        {step.model && !models.some(({ model }) => model === step.model) ? (
          <option value={step.model}>{step.model}</option>
        ) : null}
        {models.map(({ model, name }) => (
          <option key={model} value={model}>
            {name}
          </option>
        ))}
      </select>
    </Field>
  );
}

function WhoDoesIt({ step, store }: { readonly step: Worked; readonly store: DrawingStore }) {
  const type = useTextOfStep(store, step.id);
  const change: Change = (field, next) =>
    type(field, "", (now) => (isWorked(now) ? next(now) : now));
  return (
    <div className="flex flex-wrap gap-3 [&>label]:flex-1 [&>label]:basis-36">
      <AgentSelect step={step} change={change} />
      <ModelSelect step={step} change={change} />
    </div>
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
    type(field, value, (now) => (isWorked(now) ? { ...now, [field]: value } : now));
  return (
    <>
      <WhoDoesIt step={step} store={store} />
      <Field label={step.kind === "review" ? "What it judges" : "What it is asked to do"}>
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
              type(`files ${files}`, "", (now) => (now.kind === "agent" ? { ...now, files } : now));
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
