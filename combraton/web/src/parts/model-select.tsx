import type { AgentId } from "@combraton/drawing";
import { use } from "react";

import { ProjectContext, useHost } from "../host.ts";
import { useModelName } from "./model-name.ts";

/**
 * The models of an agent to choose from, after its usual one, which is `null` and says its name.
 * A model that is chosen stays in the list when the agent no longer offers it.
 */
export function ModelSelect({
  agent,
  model,
  onChange,
  className,
}: {
  readonly agent: AgentId;
  readonly model: string | null;
  readonly onChange: (model: string | null) => void;
  readonly className: string;
}) {
  const { agents, usualModel } = useHost();
  const nameOf = useModelName();
  const projectId = use(ProjectContext);
  const usual = projectId === null ? null : usualModel(projectId, agent);
  const models = agents.find((one) => one.agent === agent)?.models ?? [];
  return (
    <select
      value={model ?? ""}
      onChange={(event) => onChange(event.target.value || null)}
      className={className}
    >
      <option value="">{usual === null ? "The usual one" : `The usual one (${usual})`}</option>
      {model && !models.some((one) => one.model === model) ? (
        <option value={model}>{nameOf(agent, model)}</option>
      ) : null}
      {models.map((one) => (
        <option key={one.model} value={one.model}>
          {nameOf(agent, one.model)}
        </option>
      ))}
    </select>
  );
}
