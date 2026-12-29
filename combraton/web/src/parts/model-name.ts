import {
  type AgentId,
  agentNames,
  effortName,
  modelName,
  modelNameAmong,
  type Step,
} from "@combraton/drawing";
import type { WorksWith } from "@combraton/drawing/views";

import { useHost } from "../host.ts";

/**
 * Gives what a person reads for a model of an agent, by the lists that the app has. The agent stands
 * beside it, so it is "Opus 5.6" also without a list, as when that agent is not signed in.
 */
export function useModelName(): (agent: AgentId, model: string) => string {
  const { agents } = useHost();
  return (agent, model) => {
    const listed = agents.find((one) => one.agent === agent)?.models ?? [];
    const name = modelNameAmong(model, listed);
    return listed.some((one) => one.model === model) ? name : name.replace(/^Claude /, "");
  };
}

/** Gives the model and the effort that a step of a project would get now: "Opus 5.6, High". */
export function useUsedBy(projectId: string): (step: Step) => string | null {
  const { worksWith, usualEffort } = useHost();
  const nameOf = useModelName();
  return (step) => {
    const gets = "agent" in step ? worksWith(projectId, step) : null;
    if (!("agent" in step) || !gets?.model) return null;
    const { model, fast, ultracode } = gets;
    const effort = gets.effort ?? usualEffort(projectId, step.agent, model)?.effort;
    return [
      nameOf(step.agent, model),
      ...(effort ? [effortName(effort)] : []),
      ...(fast ? ["fast"] : []),
      ...(ultracode ? ["Ultracode"] : []),
    ].join(", ");
  };
}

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
    agentNames[agent],
    model ? nameOf(agent, model) : null,
    effort ? `effort ${effortName(effort)}` : null,
    fast ? "fast" : null,
    ultracode ? "Ultracode" : null,
  ]
    .filter((word) => word !== null)
    .join(", ");
