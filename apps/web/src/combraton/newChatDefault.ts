import type {
  ModelSelection,
  ProjectId,
  ProviderInstanceId,
  ServerProvider,
  ServerSettings,
} from "@combraton-base/contracts";
import { defaultOfAgent } from "@combraton-base/shared/usualModel";

import { resolveProjectDefaultProviderModelSelection } from "../providerInstances";

/**
 * What a new chat starts with where no default for new chats is set: the person's default for the agent
 * that it begins with. That is the one of the last chat, or the first that works. `null` without one.
 */
export function defaultOfNewChat(
  providers: readonly ServerProvider[],
  settings: ServerSettings,
  projectId: ProjectId,
  last: ProviderInstanceId | null,
): ModelSelection | null {
  const begins =
    last ?? resolveProjectDefaultProviderModelSelection(providers, settings, projectId)?.instanceId;
  const provider = providers.find(({ instanceId }) => instanceId === begins);
  return provider === undefined ? null : defaultOfAgent(provider, settings);
}
