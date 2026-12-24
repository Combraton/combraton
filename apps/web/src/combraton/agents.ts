import { type EnvironmentId, ProviderDriverKind } from "@combraton-base/contracts";
import { agentNames, type AgentId } from "@combraton/drawing";
import type { ReadyAgent } from "@combraton/web";

import {
  deriveProviderInstanceEntries,
  isProviderInstancePickerReady,
  type ProviderInstanceEntry,
} from "../providerInstances";
import { APP_VERSION } from "../branding";
import { useEnvironmentProviders } from "../state/environments";

/** The agent of a workflow file and the kind of agent the app runs for it. */
export const driverOfAgent: Readonly<Partial<Record<AgentId, ProviderDriverKind>>> = {
  claude: ProviderDriverKind.make("claudeAgent"),
  codex: ProviderDriverKind.make("codex"),
  gemini: ProviderDriverKind.make("antigravity"),
};

const agentIds: readonly AgentId[] = ["claude", "codex", "gemini"];

const entriesOf = (
  providers: Parameters<typeof deriveProviderInstanceEntries>[0] | undefined,
): readonly ProviderInstanceEntry[] => deriveProviderInstanceEntries(providers ?? []);

/** The agents that are installed and signed in on a server. */
export function useReadyAgents(environmentId: EnvironmentId): readonly ReadyAgent[] {
  const entries = entriesOf(useEnvironmentProviders().get(environmentId));
  return agentIds.flatMap((agent) => {
    const ready = entries.find(
      (entry) => entry.driverKind === driverOfAgent[agent] && isProviderInstancePickerReady(entry),
    );
    if (!ready) return [];
    return [{ agent, models: ready.models.map(({ slug, name }) => ({ model: slug, name })) }];
  });
}

/** The agent behind one of the person's set-up agents, or `null` for a kind no drawing can use. */
export function useAgentOf(environmentId: EnvironmentId, instanceId: string): AgentId | null {
  const entries = entriesOf(useEnvironmentProviders().get(environmentId));
  const kind = entries.find((entry) => entry.instanceId === instanceId)?.driverKind;
  return agentIds.find((agent) => driverOfAgent[agent] === kind) ?? null;
}

/** The versions of the app and of an agent on a server, as one line for a report. */
export function useVersions(environmentId: EnvironmentId): (agent: AgentId | null) => string {
  const entries = entriesOf(useEnvironmentProviders().get(environmentId));
  return (agent) => {
    const app = `Combraton ${APP_VERSION}`;
    if (agent === null) return app;
    const entry = entries.find((one) => one.driverKind === driverOfAgent[agent]);
    return `${app}, ${agentNames[agent]} ${entry?.snapshot.version ?? "of an unknown version"}`;
  };
}
