import { type AgentId, modelName } from "@combraton/drawing";

import { useHost } from "../host.ts";

/** Gives what a person reads for a model of an agent, by the lists that the app has. */
export function useModelName(): (agent: AgentId, model: string) => string {
  const { agents } = useHost();
  return (agent, model) => modelName(model, agents.find((one) => one.agent === agent)?.models);
}
