import { scopeProjectRef } from "@combraton-base/client-runtime/environment";
import {
  canWorkNow,
  type EnvironmentId,
  ProjectId,
  ProviderDriverKind,
  type ServerProvider,
  type ServerSettings,
  setUpAgentOf,
} from "@combraton-base/contracts";
import { effortIn, effortsOf, modelOfStep, usualEffortOf } from "@combraton-base/shared/stepModel";
import { usualModel } from "@combraton-base/shared/usualModel";
import { agentNames, type AgentId, modelName } from "@combraton/drawing";
import type { Host, ReadyAgent } from "@combraton/web";

import { APP_VERSION } from "../branding";
import { readProject, useServerConfigs } from "../state/entities";
import { useEnvironmentProviders } from "../state/environments";

/** The kind of agent whose picture the app has. MiniMax works in a Claude Code but has its own mark. */
export const driverOfAgent: Readonly<Partial<Record<AgentId, ProviderDriverKind>>> = {
  claude: ProviderDriverKind.make("claudeAgent"),
  codex: ProviderDriverKind.make("codex"),
  gemini: ProviderDriverKind.make("antigravity"),
};

const agentIds: readonly AgentId[] = ["claude", "codex", "minimax", "gemini"];

/** The agents that can work now, each in the one set-up agent that does its steps. */
export const readyAgentsIn = (providers: readonly ServerProvider[]): readonly ReadyAgent[] =>
  agentIds.flatMap((agent) => {
    const ready = setUpAgentOf(agent, providers);
    if (ready === undefined || !canWorkNow(ready)) return [];
    // MiniMax works in a Claude Code, which also lists the models of Claude.
    const models = ready.models.filter(({ isCustom }) => agent !== "minimax" || isCustom);
    return [
      {
        agent,
        models: models.map((model) => {
          const efforts = effortsOf(model);
          return { model: model.slug, name: model.name, ...(efforts && { efforts }) };
        }),
        ...(ready.modelsIncomplete ? { modelsIncomplete: true } : {}),
      },
    ];
  });

/**
 * The agent behind one of the person's set-up agents, or `null` for one that no drawing can use.
 * A second account of Claude or Codex is that agent too.
 */
export function agentIn(providers: readonly ServerProvider[], instanceId: string): AgentId | null {
  const itself = agentIds.find(
    (agent) => setUpAgentOf(agent, providers)?.instanceId === instanceId,
  );
  if (itself !== undefined) return itself;
  const kind = providers.find((provider) => provider.instanceId === instanceId)?.driver;
  return agentIds.find((agent) => kind !== undefined && driverOfAgent[agent] === kind) ?? null;
}

function useProviders(environmentId: EnvironmentId | null): readonly ServerProvider[] {
  const all = useEnvironmentProviders();
  return (environmentId === null ? undefined : all.get(environmentId)) ?? [];
}

/** The agents that can work now on a server, none while no server is known. */
export const useReadyAgents = (environmentId: EnvironmentId | null): readonly ReadyAgent[] =>
  readyAgentsIn(useProviders(environmentId));

/** The agent behind one of the person's set-up agents on a server. */
export const useAgentOf = (environmentId: EnvironmentId, instanceId: string): AgentId | null =>
  agentIn(useProviders(environmentId), instanceId);

/** The name of the model that an agent uses in a project when nobody picks one, or `null`. */
export function usualModelIn(
  providers: readonly ServerProvider[],
  settings: ServerSettings,
  project: Parameters<typeof usualModel>[3] & { readonly id: ProjectId },
  agent: AgentId,
): string | null {
  const provider = setUpAgentOf(agent, providers);
  if (provider === undefined) return null;
  const usual = usualModel(provider, settings, project.id, project);
  if (usual === null) return null;
  const listed = provider.models.map(({ slug, name }) => ({ model: slug, name }));
  return modelName(usual.model, listed);
}

/** The same for a server, or `null` as long as its settings or the project are not known. */
export function useUsualModel(environmentId: EnvironmentId): Host["usualModel"] {
  const providers = useProviders(environmentId);
  const settings = useServerConfigs().get(environmentId)?.settings;
  return (projectId, agent) => {
    const project = readProject(scopeProjectRef(environmentId, ProjectId.make(projectId)));
    if (settings === undefined || project === null) return null;
    return usualModelIn(providers, settings, project, agent);
  };
}

/** The model behind a choice in a project, where `null` is the usual one, and how hard it thinks. */
export function usualEffortIn(
  providers: readonly ServerProvider[],
  settings: ServerSettings,
  project: Parameters<typeof usualModel>[3] & { readonly id: ProjectId },
  agent: AgentId,
  model: string | null,
): ReturnType<Host["usualEffort"]> {
  const provider = setUpAgentOf(agent, providers);
  if (provider === undefined) return null;
  const choice = modelOfStep(provider, settings, project.id, project, {
    model: model ?? undefined,
  });
  if (choice === null) return null;
  const effort = effortIn(provider, choice) ?? usualEffortOf(provider, choice.model);
  return { model: choice.model, effort };
}

/** The same for a server, or `null` as long as its settings or the project are not known. */
export function useUsualEffort(environmentId: EnvironmentId): Host["usualEffort"] {
  const providers = useProviders(environmentId);
  const settings = useServerConfigs().get(environmentId)?.settings;
  return (projectId, agent, model) => {
    const project = readProject(scopeProjectRef(environmentId, ProjectId.make(projectId)));
    if (settings === undefined || project === null) return null;
    return usualEffortIn(providers, settings, project, agent, model);
  };
}

/** The versions of the app and of an agent on a server, as one line for a report. */
export function useVersions(environmentId: EnvironmentId): (agent: AgentId | null) => string {
  const providers = useProviders(environmentId);
  return (agent) => {
    const app = `Combraton ${APP_VERSION}`;
    if (agent === null) return app;
    const version = setUpAgentOf(agent, providers)?.version;
    return `${app}, ${agentNames[agent]} ${version ?? "of an unknown version"}`;
  };
}
