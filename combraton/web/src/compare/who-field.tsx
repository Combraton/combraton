// Who does a step again on a new path.
import type { AgentId, AgentStep, ReviewStep } from "@combraton/drawing";
import { use, useId } from "react";

import { ProjectContext, useHost } from "../host.ts";
import { EffortSelect } from "../parts/effort-select.tsx";
import { agentWith, besideAgent, useModelName } from "../parts/model-name.ts";
import { Select } from "../parts/select.tsx";

/** How a field of the forms of a new path looks. */
export const pathField =
  "rounded-lg border border-input bg-popover px-2 py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Who does a step again. */
export interface Who {
  readonly agent: AgentId;
  readonly model: string | null;
  /** How hard it thinks, when the person chose that. */
  readonly effort?: string;
}

/** Who did a step before, as its drawing says it. */
export const whoDid = ({ agent, model, effort }: AgentStep | ReviewStep): Who => ({
  agent,
  model: model ?? null,
  ...(effort === undefined ? {} : { effort }),
});

const isSame = (one: Who, other: Who | null) =>
  one.agent === other?.agent && one.model === other.model;

// Two models can have the same words, so a choice is known by its agent and its id.
const keyOf = ({ agent, model }: Who) => `${agent} ${model ?? ""}`;

// Every agent that is ready, with its usual model and each other one.
function useChoices(value: Who | null) {
  const { agents, usualModel } = useHost();
  const nameOf = useModelName();
  const projectId = use(ProjectContext);
  const usualOf = (agent: AgentId) => {
    const name = projectId === null ? null : usualModel(projectId, agent);
    const known = name === null ? "" : ` (${besideAgent(agent, name)})`;
    return agentWith(agent, `its usual model${known}`);
  };
  const ready = agents.flatMap(({ agent, models }) => [
    { agent, model: null, words: usualOf(agent) },
    ...models.map(({ model }) => ({
      agent,
      model,
      words: agentWith(agent, nameOf(agent, model)),
    })),
  ]);
  if (value === null || ready.some((one) => isSame(one, value))) return ready;
  // One that was chosen before and is not ready now is still what would be sent, so it shows.
  const { agent, model } = value;
  const words = agentWith(agent, model === null ? "its usual model" : nameOf(agent, model));
  return [...ready, { ...value, words }];
}

interface EffortProps {
  readonly now: Who;
  readonly choose: (who: Who) => void;
}

function EffortAgain({ now: { agent, model, effort }, choose }: EffortProps) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="font-medium">
        Effort
      </label>
      <EffortSelect
        {...{ id, agent, model }}
        effort={effort ?? null}
        onChange={(chosen) =>
          choose(chosen === null ? { agent, model } : { agent, model, effort: chosen })
        }
        className={pathField}
      />
    </>
  );
}

/** The choice of the agent, the model and the effort. `null` is "as before", which is `before`. */
export function WhoField({
  before,
  value,
  onChange,
}: {
  readonly before: Who;
  readonly value: Who | null;
  readonly onChange: (by: Who | null) => void;
}) {
  const id = useId();
  const options = useChoices(value);
  const now = value ?? before;
  // With only another effort, the agent and the model are the same as before.
  const choose = (who: Who) =>
    onChange(isSame(who, before) && who.effort === before.effort ? null : who);
  return (
    <>
      <label htmlFor={id} className="font-medium">
        Who does it this time?
      </label>
      <Select
        id={id}
        value={isSame(now, before) ? "" : keyOf(now)}
        onChange={(event) => {
          const chosen = options.find((one) => keyOf(one) === event.target.value);
          if (chosen) choose({ agent: chosen.agent, model: chosen.model });
          else onChange(null);
        }}
        className={pathField}
      >
        <option value="">The same as before</option>
        {options.map((one) => (
          <option key={keyOf(one)} value={keyOf(one)}>
            {one.words}
          </option>
        ))}
      </Select>
      <EffortAgain now={now} choose={choose} />
    </>
  );
}
