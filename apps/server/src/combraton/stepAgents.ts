import type { AgentId } from "@combraton/drawing";
import { RunnerError } from "@combraton/runner";
import {
  DEFAULT_MODEL_BY_PROVIDER,
  type ModelSelection,
  type ProjectId,
  type ServerProvider,
} from "@combraton-base/contracts";
import { resolveProjectSettings } from "@combraton-base/shared/projectSettings";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import { agentNow, nameOfInstance } from "./agents.ts";

/** Whether this provider instance is known to have no login. */
export const signedOut = Effect.fn("stepRunner.signedOut")(function* (instanceId: string) {
  const providers = yield* (yield* ProviderRegistry.ProviderRegistry).getProviders;
  const provider = providers.find((candidate) => candidate.instanceId === instanceId);
  return provider?.auth.status === "unauthenticated";
});

const checkReady = Effect.fnUntraced(function* (agent: AgentId) {
  const now = agentNow(agent, yield* (yield* ProviderRegistry.ProviderRegistry).getProviders);
  return "why" in now ? yield* new RunnerError(now) : now;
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
    return { instanceId: provider.instanceId, model };
  }
  const usual = yield* usualModel(how.projectId, provider).pipe(
    Effect.mapError(
      (cause) =>
        new RunnerError({ why: "failed", message: "The settings could not be read.", cause }),
    ),
  );
  if (usual !== undefined) return usual;
  const message = `${nameOfInstance(provider.instanceId)} has no model to work with.`;
  return yield* new RunnerError({ why: "agentFailed", message });
});
