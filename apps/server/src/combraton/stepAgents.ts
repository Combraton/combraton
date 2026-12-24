import type { AgentId } from "@combraton/drawing";
import { RunnerError } from "@combraton/runner";
import type { ModelSelection, ProjectId, ServerProvider } from "@combraton-base/contracts";
import { usualModel } from "@combraton-base/shared/usualModel";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import { checkReady, nameOfInstance } from "./agents.ts";

/** Whether this provider instance is known to have no login. */
export const signedOut = Effect.fn("stepRunner.signedOut")(function* (instanceId: string) {
  const providers = yield* (yield* ProviderRegistry.ProviderRegistry).getProviders;
  const provider = providers.find((candidate) => candidate.instanceId === instanceId);
  return provider?.auth.status === "unauthenticated";
});

const usualModelIn = Effect.fnUntraced(function* (projectId: ProjectId, provider: ServerProvider) {
  const project = yield* (yield* ProjectService.ProjectService).getById(projectId);
  const settings = yield* (yield* ServerSettings.ServerSettingsService).getSettings;
  return usualModel(provider, settings, projectId, Option.getOrNull(project));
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
  const usual = yield* usualModelIn(how.projectId, provider).pipe(
    Effect.mapError(
      (cause) =>
        new RunnerError({ why: "failed", message: "The settings could not be read.", cause }),
    ),
  );
  if (usual !== null) return usual;
  const message = `${nameOfInstance(provider.instanceId)} has no model to work with.`;
  return yield* new RunnerError({ why: "agentFailed", message });
});
