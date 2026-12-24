import type { AgentId } from "@combraton/drawing";

import { useHost } from "../host.ts";

/**
 * The models of an agent to choose from, after its usual one, which is `null`. A model that is
 * chosen stays in the list when the agent no longer offers it.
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
  const models = useHost().agents.find((one) => one.agent === agent)?.models ?? [];
  return (
    <select
      value={model ?? ""}
      onChange={(event) => onChange(event.target.value || null)}
      className={className}
    >
      <option value="">The usual one</option>
      {model && !models.some((one) => one.model === model) ? (
        <option value={model}>{model}</option>
      ) : null}
      {models.map((one) => (
        <option key={one.model} value={one.model}>
          {one.name}
        </option>
      ))}
    </select>
  );
}
