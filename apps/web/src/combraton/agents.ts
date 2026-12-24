import { type EnvironmentId, instanceOfAgent, ProviderDriverKind } from "@combraton-base/contracts";
import type { AgentId } from "@combraton/drawing";
import type { ReadyAgent } from "@combraton/web";

import {
  deriveProviderInstanceEntries,
  isProviderInstancePickerReady,
  type ProviderInstanceEntry,
} from "../providerInstances";
import { useEnvironmentProviders } from "../state/environments";

/** The kind of agent whose picture the app has. MiniMax works in a Claude Code but has its own mark. */
export const driverOfAgent: Readonly<Partial<Record<AgentId, ProviderDriverKind>>> = {
  claude: ProviderDriverKind.make("claudeAgent"),
  codex: ProviderDriverKind.make("codex"),
  gemini: ProviderDriverKind.make("antigravity"),
};

const agentIds: readonly AgentId[] = ["claude", "codex", "minimax", "gemini"];

/** The agents that can work now, each in the one set-up agent that does its steps. */
export const readyAgentsIn = (entries: readonly ProviderInstanceEntry[]): readonly ReadyAgent[] =>
  agentIds.flatMap((agent) => {
    const ready = entries.find(
      (entry) =>
        entry.instanceId === instanceOfAgent[agent] && isProviderInstancePickerReady(entry),
    );
    if (!ready) return [];
    // MiniMax works in a Claude Code, which also lists the models of Claude.
    const models = ready.models.filter(({ isCustom }) => agent !== "minimax" || isCustom);
    return [{ agent, models: models.map(({ slug, name }) => ({ model: slug, name })) }];
  });

/**
 * The agent behind one of the person's set-up agents, or `null` for one that no drawing can use.
 * A second account of Claude or Codex is that agent too.
 */
export function agentIn(
  entries: readonly ProviderInstanceEntry[],
  instanceId: string,
): AgentId | null {
  const itself = agentIds.find((agent) => instanceOfAgent[agent] === instanceId);
  if (itself !== undefined) return itself;
  const kind = entries.find((entry) => entry.instanceId === instanceId)?.driverKind;
  return agentIds.find((agent) => kind !== undefined && driverOfAgent[agent] === kind) ?? null;
}

const useEntries = (environmentId: EnvironmentId) =>
  deriveProviderInstanceEntries(useEnvironmentProviders().get(environmentId) ?? []);

/** The agents that can work now on a server. */
export const useReadyAgents = (environmentId: EnvironmentId): readonly ReadyAgent[] =>
  readyAgentsIn(useEntries(environmentId));

/** The agent behind one of the person's set-up agents on a server. */
export const useAgentOf = (environmentId: EnvironmentId, instanceId: string): AgentId | null =>
  agentIn(useEntries(environmentId), instanceId);
