import type { AgentId } from "@combraton/drawing";
import { RunnerError } from "@combraton/runner";
import {
  DEFAULT_MODEL_BY_PROVIDER,
  type ModelSelection,
  type ProjectId,
  ProviderInstanceId,
  type ServerProvider,
} from "@combraton-base/contracts";
import { resolveProjectSettings } from "@combraton-base/shared/projectSettings";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Struct from "effect/Struct";

import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";

/** How long a step waits for the app to find its agent. */
const LONGEST_LOOK = "30 seconds";

/** The provider instance behind each agent, and what the person calls it. */
const agents: Record<AgentId, { readonly instanceId: string; readonly name: string }> = {
  claude: { instanceId: "claudeAgent", name: "Claude" },
  codex: { instanceId: "codex", name: "Codex" },
  minimax: { instanceId: "minimax", name: "MiniMax" },
  gemini: { instanceId: "antigravity", name: "Gemini" },
};

/** The agent that works in this provider instance, or `null` when no drawing can use it. */
export const agentOfInstance = (instanceId: string) =>
  Struct.keys(agents).find((agent) => agents[agent].instanceId === instanceId) ?? null;

/** What the person calls the agent that works in this provider instance. */
export const nameOfInstance = (instanceId: string) =>
  Object.values(agents).find((agent) => agent.instanceId === instanceId)?.name ?? "The agent";

const isSignedOut = (provider: ServerProvider | undefined) =>
  provider?.auth.status === "unauthenticated";

/** Whether this provider instance is known to have no login. */
export const signedOut = Effect.fn("stepRunner.signedOut")(function* (instanceId: string) {
  const providers = yield* (yield* ProviderRegistry.ProviderRegistry).getProviders;
  return isSignedOut(providers.find((provider) => provider.instanceId === instanceId));
});

/** The sentence for the person when an agent has no login. */
export const signInFirst = (name: string) => `${name} is signed out. Sign in, then continue.`;

const seemsReady = (provider: ServerProvider | undefined) =>
  provider !== undefined && provider.installed && !isSignedOut(provider);

/**
 * An agent as the app knows it. Right after its start, the app has not looked for the agents yet
 * and calls each of them missing. So one that seems not to be ready is looked for once more.
 */
const lookFor = Effect.fnUntraced(function* (agent: AgentId) {
  const registry = yield* ProviderRegistry.ProviderRegistry;
  const find = (providers: readonly ServerProvider[]) =>
    providers.find(({ instanceId }) => instanceId === agents[agent].instanceId);
  const known = find(yield* registry.getProviders);
  if (seemsReady(known) || known?.enabled === false) return known;
  const { instanceId, name } = agents[agent];
  return yield* registry.refreshInstance(ProviderInstanceId.make(instanceId)).pipe(
    Effect.map(find),
    Effect.timeoutOrElse({
      duration: LONGEST_LOOK,
      orElse: () =>
        new RunnerError({
          why: "agentFailed",
          message: `The app is still looking for ${name} on this computer. Try again in a moment.`,
        }),
    }),
  );
});

/** The provider behind an agent. It fails with the reason when the agent cannot work now. */
export const checkReady = Effect.fn("stepRunner.checkReady")(function* (agent: AgentId) {
  const { name } = agents[agent];
  const provider = yield* lookFor(agent);
  const notReady = (message: string) => new RunnerError({ why: "agentFailed", message });
  if (provider === undefined) return yield* notReady(`${name} is not set up in the settings.`);
  if (!provider.enabled) return yield* notReady(`${name} is switched off in the settings.`);
  if (isSignedOut(provider)) {
    return yield* new RunnerError({ why: "signedOut", message: signInFirst(name) });
  }
  if (!provider.installed) return yield* notReady(`${name} is not installed on this computer.`);
  return provider;
});

/** The person's usual model for an agent: the one of the project, or the usual one of the agent. */
const usualModel = Effect.fnUntraced(function* (projectId: ProjectId, provider: ServerProvider) {
  const project = yield* (yield* ProjectService.ProjectService).getById(projectId);
  const settings = yield* (yield* ServerSettings.ServerSettingsService).getSettings;
  const { defaultModelSelection } = resolveProjectSettings(
    settings,
    projectId,
    Option.getOrNull(project),
  ).settings;
  if (defaultModelSelection?.instanceId === provider.instanceId) return defaultModelSelection;
  const model =
    provider.models.find(({ isDefault }) => isDefault === true)?.slug ??
    DEFAULT_MODEL_BY_PROVIDER[provider.driver] ??
    provider.models[0]?.slug;
  return model === undefined ? undefined : { instanceId: provider.instanceId, model };
});

/** The provider and model that do a step. It fails with the reason when the agent is not ready. */
export const modelFor = Effect.fn("stepRunner.modelFor")(function* (how: {
  readonly agent: AgentId;
  readonly model?: string | undefined;
  readonly projectId: ProjectId;
}): Effect.fn.Return<
  ModelSelection,
  RunnerError,
  | ProviderRegistry.ProviderRegistry
  | ProjectService.ProjectService
  | ServerSettings.ServerSettingsService
> {
  const provider = yield* checkReady(how.agent);
  const { model } = how;
  if (model !== undefined) {
    return { instanceId: ProviderInstanceId.make(agents[how.agent].instanceId), model };
  }
  const usual = yield* usualModel(how.projectId, provider).pipe(
    Effect.mapError(
      (cause) =>
        new RunnerError({ why: "failed", message: "The settings could not be read.", cause }),
    ),
  );
  if (usual !== undefined) return usual;
  const message = `${agents[how.agent].name} has no model to work with.`;
  return yield* new RunnerError({ why: "agentFailed", message });
});
