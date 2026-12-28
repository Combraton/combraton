import { type AgentId, agentNames, effortName, modelName } from "@combraton/drawing";

import { useHost } from "../host.ts";

/** Gives what a person reads for a model of an agent, by the lists that the app has. */
export function useModelName(): (agent: AgentId, model: string) => string {
  const { agents } = useHost();
  return (agent, model) => modelName(model, agents.find((one) => one.agent === agent)?.models);
}

/** Who works, with the model and the effort that were chosen: "Codex, GPT-6 Luna, effort Low". */
export const workerName = (
  { agent, model, effort }: { agent: AgentId; model?: string | null; effort?: string },
  nameOf: (agent: AgentId, model: string) => string = (_agent, id) => modelName(id),
): string =>
  [
    agentNames[agent],
    model ? nameOf(agent, model) : null,
    effort ? `effort ${effortName(effort)}` : null,
  ]
    .filter((word) => word !== null)
    .join(", ");
