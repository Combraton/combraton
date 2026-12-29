import {
  type AgentId,
  type AgentStep,
  effortName,
  type ReviewStep,
  type Step,
} from "@combraton/drawing";
import { useState } from "react";

import { useHost } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { AgentOptions } from "../parts/agent-options.tsx";
import { ClosedLine, PlainLine } from "../parts/closed-line.tsx";
import { EffortSelect, useLevelsOf } from "../parts/effort-select.tsx";
import { Field, fieldLook, FieldOfButton } from "../parts/field.tsx";
import { useModelName } from "../parts/model-name.ts";
import { ModelPicker } from "../parts/model-picker.tsx";
import { Select } from "../parts/select.tsx";
import { StepMark } from "../parts/step-mark.tsx";
import type { Changes } from "./store-state.ts";
import { useTextOfStep } from "./use-text-of-step.ts";

type Worked = AgentStep | ReviewStep;

const isWorked = (step: Step): step is Worked => step.kind === "agent" || step.kind === "review";

type Change = (field: string, next: (now: Worked) => Worked) => void;

function useChange(step: Worked, store: Changes): Change {
  const type = useTextOfStep(store, step.id);
  return (field, next) => type(field, (now) => (isWorked(now) ? next(now) : now));
}

// A model belongs to its agent. The effort stays where the next model offers it, and what is lost is
// told in one sentence.
function useWho(step: Worked, change: Change) {
  const levelsOf = useLevelsOf();
  const nameOf = useModelName();
  const [lost, setLost] = useState<string | null>(null);
  const choose = (field: string, agent: AgentId, model: string | null) => {
    const { levels } = levelsOf(agent, model);
    const offers = (effort: string | undefined) => levels.some((one) => one.effort === effort);
    const who = model === null ? agentNames[agent] : nameOf(agent, model);
    const why = (effort: string) =>
      // Without a list nobody knows what it offers.
      levels.length === 0
        ? "does not say which efforts it has"
        : `does not offer the effort ${effortName(effort)}`;
    setLost(
      step.effort === undefined || offers(step.effort)
        ? null
        : `${who} ${why(step.effort)}. It works with its usual one now.`,
    );
    change(field, ({ model: _, effort, ...now }) => ({
      ...now,
      agent,
      ...(model === null ? {} : { model }),
      ...(effort !== undefined && offers(effort) ? { effort } : {}),
    }));
  };
  // Undo brings the effort back, and then nothing is lost any more.
  return { choose, lost: step.effort === undefined ? lost : null };
}

// Only agents that are ready can be picked. The one the step has stays, and says that it is not.
function AgentField({
  step,
  onPick,
}: {
  readonly step: Worked;
  readonly onPick: (agent: string) => void;
}) {
  return (
    <Field label="Agent">
      <span className="relative grid">
        <Select
          value={step.agent}
          onChange={(event) => onPick(event.target.value)}
          className={`${fieldLook} ps-9`}
        >
          <AgentOptions chosen={step.agent} />
        </Select>
        <span className="pointer-events-none absolute inset-y-0 start-2 flex items-center">
          <StepMark agent={step.agent} kind={step.kind} />
        </span>
      </span>
    </Field>
  );
}

/** Who does the step: the agent, its model and how hard it thinks, in one row. */
export function WhoFields({ step, store }: { readonly step: Worked; readonly store: Changes }) {
  const change = useChange(step, store);
  const { choose, lost } = useWho(step, change);
  const model = step.model ?? null;
  const { agents } = useHost();
  const pickAgent = (id: string) => {
    const agent = agents.find((one) => one.agent === id)?.agent;
    if (agent !== undefined && agent !== step.agent) choose(`agent ${agent}`, agent, null);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid gap-2.5 @min-[25rem]/panel:grid-cols-[1.15fr_1.15fr_1fr]">
        <AgentField step={step} onPick={pickAgent} />
        <FieldOfButton label="Model">
          {(labelledBy) => (
            <ModelPicker
              agent={step.agent}
              model={model}
              onChange={(next) => choose(`model ${next}`, step.agent, next)}
              className={fieldLook}
              labelledBy={labelledBy}
            />
          )}
        </FieldOfButton>
        <Field label="Effort">
          <EffortSelect
            agent={step.agent}
            model={model}
            effort={step.effort ?? null}
            onChange={(effort) =>
              change(`effort ${effort}`, ({ effort: _, ...now }) =>
                effort ? { ...now, effort } : now,
              )
            }
            className={fieldLook}
          />
        </Field>
      </div>
      <p role="status" className="text-xs text-muted-foreground empty:hidden">
        {lost}
      </p>
    </div>
  );
}

/** What the step is asked to do. */
export function BriefField({ step, store }: { readonly step: Worked; readonly store: Changes }) {
  const change = useChange(step, store);
  return (
    <Field label="What it is told">
      <textarea
        rows={4}
        value={step.brief}
        placeholder={`What should ${agentNames[step.agent]} do in this step?`}
        onChange={(event) => {
          const brief = event.target.value;
          change("brief", (now) => ({ ...now, brief }));
        }}
        className={`${fieldLook} field-sizing-content max-h-64 min-h-25`}
      />
    </Field>
  );
}

/** The line with what the step hands on. */
export function GivesLine({ step, store }: { readonly step: Worked; readonly store: Changes }) {
  const change = useChange(step, store);
  const says = step.gives.trim();
  return (
    <ClosedLine label="Hands on" says={says === "" ? "Not said yet" : says}>
      <Field label="What it hands on, in a few words">
        <input
          value={step.gives}
          onChange={(event) => {
            const gives = event.target.value;
            change("gives", (now) => ({ ...now, gives }));
          }}
          className={fieldLook}
        />
      </Field>
    </ClosedLine>
  );
}

const filesWords = { changes: "It may change files", reads: "It only reads files" } as const;

/** The line with whether the step may change files. */
export function FilesLine({ step, store }: { readonly step: Worked; readonly store: Changes }) {
  const change = useChange(step, store);
  if (step.kind === "review") return <PlainLine label="Files" says="A review only reads files" />;
  return (
    <ClosedLine label="Files" says={filesWords[step.files]}>
      <Field label="What it may do with files">
        <Select
          value={step.files}
          onChange={(event) => {
            const files = event.target.value === "reads" ? "reads" : "changes";
            change(`files ${files}`, (now) => (now.kind === "agent" ? { ...now, files } : now));
          }}
        >
          <option value="changes">{filesWords.changes}</option>
          <option value="reads">{filesWords.reads}</option>
        </Select>
      </Field>
    </ClosedLine>
  );
}
