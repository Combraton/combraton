import { type AgentId, agentNames, effortName } from "@combraton/drawing";
import { use } from "react";

import { ProjectContext, useHost } from "../host.ts";

// What the app knows of the levels of a model. `null` is the usual model of the agent.
function useLevels(agent: AgentId, model: string | null, effort: string | null) {
  const { agents, usualEffort, worksWith } = useHost();
  const projectId = use(ProjectContext);
  const usual = projectId === null ? null : usualEffort(projectId, agent, model);
  const id = model ?? usual?.model;
  const { models = [] } = agents.find((one) => one.agent === agent) ?? {};
  const levels = models.find((one) => one.model === id)?.efforts ?? [];
  const nameOf = (effort: string) =>
    levels.find((level) => level.effort === effort)?.name ?? effortName(effort);
  const how = { agent, ...(model !== null && { model }), ...(effort !== null && { effort }) };
  const gets = projectId === null ? null : worksWith(projectId, how);
  const isUsed = gets === null || gets.effort === effort;
  return { levels, nameOf, usual: usual?.effort ?? null, isUsed };
}

/**
 * How hard a model can think, to choose from, after its usual level, which is `null`. A model whose
 * levels nobody knows gives no choice and says why. A level that is chosen stays in the list, and says
 * when the agent does not get it.
 */
export function EffortSelect({
  agent,
  model,
  effort,
  onChange,
  className,
  id,
}: {
  readonly agent: AgentId;
  readonly model: string | null;
  readonly effort: string | null;
  readonly onChange: (effort: string | null) => void;
  readonly className: string;
  readonly id?: string;
}) {
  const { levels, nameOf, usual, isUsed } = useLevels(agent, model, effort);
  if (levels.length === 0 && effort === null) {
    return (
      <p className="py-2 text-xs font-normal text-muted-foreground">
        {agentNames[agent]} does not say which efforts this model has. It works with its usual one.
      </p>
    );
  }
  const isListed = levels.some((level) => level.effort === effort);
  return (
    <select
      id={id}
      value={effort ?? ""}
      onChange={(event) => onChange(event.target.value || null)}
      className={className}
    >
      <option value="">
        {usual === null ? "The usual one" : `The usual one (${nameOf(usual)})`}
      </option>
      {effort !== null && !isListed ? (
        <option value={effort}>{`${nameOf(effort)}${isUsed ? "" : " (not used)"}`}</option>
      ) : null}
      {levels.map((level) => (
        <option key={level.effort} value={level.effort}>
          {level.name}
        </option>
      ))}
    </select>
  );
}
