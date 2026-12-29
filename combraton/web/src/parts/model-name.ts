import {
  type AgentId,
  agentNames,
  effortName,
  modelName,
  modelNameAmong,
} from "@combraton/drawing";
import type { WorksWith } from "@combraton/drawing/views";

import { useHost } from "../host.ts";

/** Gives what a person reads for a model of an agent, by the lists that the app has. */
export function useModelName(): (agent: AgentId, model: string) => string {
  const { agents } = useHost();
  return (agent, model) =>
    modelNameAmong(model, agents.find((one) => one.agent === agent)?.models ?? []);
}

/** An agent and its model in one breath: "Claude Code, Opus 5.5", without a second "Claude". */
export const agentWith = (agent: AgentId, name: string): string =>
  `${agentNames[agent]}, ${agent === "claude" ? name.replace(/^Claude (?=\S)/, "") : name}`;

/** Who works, with the model and the effort that it gets: "Codex, GPT-6 Luna, effort Low". */
export const workerName = (
  {
    agent,
    model,
    effort,
    fast,
    ultracode,
  }: { agent: AgentId; model?: string | null } & Partial<Omit<WorksWith, "model">>,
  nameOf: (agent: AgentId, model: string) => string = (_agent, id) => modelName(id),
): string =>
  [
    model ? agentWith(agent, nameOf(agent, model)) : agentNames[agent],
    effort ? `effort ${effortName(effort)}` : null,
    fast ? "fast" : null,
    ultracode ? "Ultracode" : null,
  ]
    .filter((word) => word !== null)
    .join(", ");
