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
import {
  effortsOf,
  modelOfStep,
  usualEffortOf,
  worksWithOf,
} from "@combraton-base/shared/stepModel";
import type { LegacyProjectSettingsFields } from "@combraton-base/shared/projectSettings";
import { agentNames, type AgentId, modelNameAmong } from "@combraton/drawing";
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

/** The agents of a server for our screens: those that can work, and who has to be signed in first. */
export function useAgents(environmentId: EnvironmentId): Pick<Host, "agents" | "isSignedOut"> {
  const providers = useProviders(environmentId);
  return {
    agents: readyAgentsIn(providers),
    isSignedOut: (agent) => setUpAgentOf(agent, providers)?.auth.status === "unauthenticated",
  };
}

/** The agent behind one of the person's set-up agents on a server. */
export const useAgentOf = (environmentId: EnvironmentId, instanceId: string): AgentId | null =>
  agentIn(useProviders(environmentId), instanceId);

type ProjectOf = LegacyProjectSettingsFields & { readonly id: ProjectId };

/** What an agent would really get for a step in a project now, or `null` when nobody knows. */
export function worksWithIn(
  providers: readonly ServerProvider[],
  settings: ServerSettings,
  project: ProjectOf,
  { agent, ...how }: Parameters<Host["worksWith"]>[1],
): ReturnType<Host["worksWith"]> {
  const provider = setUpAgentOf(agent, providers);
  if (provider === undefined) return null;
  const choice = modelOfStep(provider, settings, project.id, project, how);
  return choice && worksWithOf(provider, choice);
}

/** The name of the model that an agent uses in a project when nobody picks one, or `null`. */
export function usualModelIn(
  providers: readonly ServerProvider[],
  settings: ServerSettings,
  project: ProjectOf,
  agent: AgentId,
): string | null {
  const usual = worksWithIn(providers, settings, project, { agent });
  if (usual?.model === undefined) return null;
  const listed = setUpAgentOf(agent, providers)?.models ?? [];
  const names = listed.map(({ slug, name }) => ({ model: slug, name }));
  const more = `${usual.fast ? ", fast" : ""}${usual.ultracode ? ", Ultracode" : ""}`;
  return `${modelNameAmong(usual.model, names)}${more}`;
}

/** The model behind a choice in a project, where `null` is the usual one, and how hard it thinks. */
export function usualEffortIn(
  providers: readonly ServerProvider[],
  settings: ServerSettings,
  project: ProjectOf,
  agent: AgentId,
  model: string | null,
): ReturnType<Host["usualEffort"]> {
  const provider = setUpAgentOf(agent, providers);
  const gets = worksWithIn(providers, settings, project, { agent, ...(model && { model }) });
  if (provider === undefined || gets?.model === undefined) return null;
  return { model: gets.model, effort: gets.effort ?? usualEffortOf(provider, gets.model) };
}

/** The three above for a server. Each is `null` as long as its settings or the project are not known. */
export function useUsual(
  environmentId: EnvironmentId,
): Pick<Host, "usualModel" | "usualEffort" | "worksWith"> {
  const providers = useProviders(environmentId);
  const settings = useServerConfigs().get(environmentId)?.settings;
  const ask =
    <How extends readonly unknown[], Answer>(
      read: (
        providers: readonly ServerProvider[],
        settings: ServerSettings,
        project: ProjectOf,
        ...how: How
      ) => Answer | null,
    ) =>
    (projectId: string, ...how: How): Answer | null => {
      const project = readProject(scopeProjectRef(environmentId, ProjectId.make(projectId)));
      if (settings === undefined || project === null) return null;
      return read(providers, settings, project, ...how);
    };
  return {
    usualModel: ask(usualModelIn),
    usualEffort: ask(usualEffortIn),
    worksWith: ask(worksWithIn),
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
