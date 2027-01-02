import { type AgentId, agentNames, effortName } from "@combraton/drawing";
import { use } from "react";

import { ProjectContext, useHost } from "../host.ts";
import { Select } from "./select.tsx";
import { WholeName } from "./whole-name.tsx";

/** Gives the levels that a model offers, as far as the app knows them. `null` is the usual model. */
export function useLevelsOf() {
  const { agents, usualEffort } = useHost();
  const projectId = use(ProjectContext);
  return (agent: AgentId, model: string | null) => {
    const usual = projectId === null ? null : usualEffort(projectId, agent, model);
    const id = model ?? usual?.model;
    const { models = [] } = agents.find((one) => one.agent === agent) ?? {};
    const levels = models.find((one) => one.model === id)?.efforts ?? [];
    return { levels, usual: usual?.effort ?? null };
  };
}

// What the app knows of the levels of a model. `null` is the usual model of the agent.
function useLevels(agent: AgentId, model: string | null, effort: string | null) {
  const { worksWith } = useHost();
  const projectId = use(ProjectContext);
  const { levels, usual } = useLevelsOf()(agent, model);
  const nameOf = (effort: string) =>
    levels.find((level) => level.effort === effort)?.name ?? effortName(effort);
  const how = { agent, ...(model !== null && { model }), ...(effort !== null && { effort }) };
  const gets = projectId === null ? null : worksWith(projectId, how);
  const isUsed = gets === null || gets.effort === effort;
  return { levels, nameOf, usual, isUsed };
}

// A list that is off, in its place. Why it is off stands under the pointer.
function NotOffered({ agent, id, className }: Pick<EffortProps, "agent" | "id" | "className">) {
  const why = `${agentNames[agent]} does not say which efforts this model has. It works with its usual one.`;
  return (
    <WholeName name={why}>
      {/* A list that is off does not hear the pointer. */}
      <span className="grid *:pointer-events-none">
        <Select id={id} disabled className={className}>
          <option>Not offered</option>
        </Select>
      </span>
    </WholeName>
  );
}

interface EffortProps {
  readonly agent: AgentId;
  readonly model: string | null;
  readonly effort: string | null;
  readonly onChange: (effort: string | null) => void;
  readonly className: string;
  readonly id?: string | undefined;
}

/**
 * How hard a model can think, to choose from, after its usual level, which is `null`. A model whose
 * levels nobody knows gives no choice and says so. A level that is chosen stays in the list, and says
 * when the agent does not get it.
 */
export function EffortSelect({ agent, model, effort, onChange, className, id }: EffortProps) {
  const { levels, nameOf, usual, isUsed } = useLevels(agent, model, effort);
  if (levels.length === 0 && effort === null) return <NotOffered {...{ agent, id, className }} />;
  const isListed = levels.some((level) => level.effort === effort);
  return (
    <Select
      id={id}
      value={effort ?? ""}
      onChange={(event) => onChange(event.target.value || null)}
      className={className}
    >
      <option value="">{usual === null ? "The usual one" : `${nameOf(usual)} (usual)`}</option>
      {effort !== null && !isListed ? (
        <option value={effort}>{`${nameOf(effort)}${isUsed ? "" : " (not used)"}`}</option>
      ) : null}
      {levels.map((level) => (
        <option key={level.effort} value={level.effort}>
          {level.name}
        </option>
      ))}
    </Select>
  );
}
