import type { AgentId } from "@combraton/drawing";
import { RunnerError, type StepHandle } from "@combraton/runner";
import {
  type ModelSelection,
  type ProjectId,
  type ServerProvider,
  setUpAgentOf,
} from "@combraton-base/contracts";
import { modelOfStep, worksWithOf } from "@combraton-base/shared/stepModel";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import { checkReady, nameOfInstance } from "./agents.ts";
import { turnsOf } from "./stepChats.ts";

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

/** What an agent would be started with for a step now, or `null` when nobody knows. */
export const wouldWorkWith = Effect.fn("stepRunner.wouldWorkWith")(function* (how: Work) {
  const { getProviders } = yield* ProviderRegistry.ProviderRegistry;
  const provider = setUpAgentOf(how.agent, yield* getProviders);
  if (provider === undefined) return null;
  const choice = yield* choiceIn(provider, how);
  return choice && worksWithOf(provider, choice);
});

/**
 * A step that has started, with what its agent got. That is read from its turn: the settings can be
 * others by now, and the person can choose another model for a later turn of the same chat.
 */
export const startedStep = Effect.fn("stepRunner.startedStep")(function* (
  key: string,
  chatId: string,
  messageId: string,
) {
  const { getProviders } = yield* ProviderRegistry.ProviderRegistry;
  const worksWith = yield* Effect.gen(function* () {
    const turn = (yield* turnsOf(chatId)).find((one) => one.userMessageId === messageId);
    const provider = (yield* getProviders).find(
      ({ instanceId }) => instanceId === turn?.modelSelection.instanceId,
    );
    return turn && provider ? worksWithOf(provider, turn.modelSelection) : null;
  }).pipe(
    // The step works without it. The page then names only the agent.
    Effect.catch((error) =>
      Effect.logWarning("What a step works with is not known", error).pipe(Effect.as(null)),
    ),
  );
  return { key, chatId, ...(worksWith && { worksWith }) } satisfies StepHandle;
});
