import type { AgentId } from "@combraton/drawing";
import { RunnerError } from "@combraton/runner";
import type { ModelSelection, ProjectId, ServerProvider } from "@combraton-base/contracts";
import { modelOfStep } from "@combraton-base/shared/stepModel";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import { checkReady, nameOfInstance } from "./agents.ts";

/** Who does a step, with the model and the effort that its drawing names. */
interface Work {
  readonly agent: AgentId;
  readonly model?: string | undefined;
  readonly effort?: string | undefined;
  readonly projectId: ProjectId;
}

/** Whether this provider instance is known to have no login. */
export const signedOut = Effect.fn("stepRunner.signedOut")(function* (instanceId: string) {
  const providers = yield* (yield* ProviderRegistry.ProviderRegistry).getProviders;
  const provider = providers.find((candidate) => candidate.instanceId === instanceId);
  return provider?.auth.status === "unauthenticated";
});

const choiceIn = Effect.fnUntraced(function* (provider: ServerProvider, how: Work) {
  const { projectId } = how;
  const project = yield* (yield* ProjectService.ProjectService).getById(projectId);
  const settings = yield* (yield* ServerSettings.ServerSettingsService).getSettings;
  return modelOfStep(provider, settings, projectId, Option.getOrNull(project), how);
});

/** The provider, the model and the effort that do a step. It fails with the reason when the agent is not ready. */
export const modelFor = Effect.fn("stepRunner.modelFor")(function* (
  how: Work,
): Effect.fn.Return<
  ModelSelection,
  RunnerError,
  | ProviderRegistry.ProviderRegistry
  | ProjectService.ProjectService
  | ServerSettings.ServerSettingsService
> {
  const provider = yield* checkReady(how.agent);
  const choice = yield* choiceIn(provider, how).pipe(
    Effect.mapError(
      (cause) =>
        new RunnerError({ why: "failed", message: "The settings could not be read.", cause }),
    ),
  );
  if (choice !== null) return choice;
  const message = `${nameOfInstance(provider.instanceId)} has no model to work with.`;
  return yield* new RunnerError({ why: "agentFailed", message });
});
