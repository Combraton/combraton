import {
  DEFAULT_MODEL_BY_PROVIDER,
  type ModelSelection,
  type ProjectId,
  type ServerProvider,
  type ServerSettings,
} from "@combraton-base/contracts";

import { type LegacyProjectSettingsFields, resolveProjectSettings } from "./projectSettings.ts";

/**
 * The model that an agent uses when nobody picks one: the one of the project, or the usual one of the
 * agent. The server works with it and the page names it, so both ask here.
 */
export function usualModel(
  provider: ServerProvider,
  settings: ServerSettings,
  projectId: ProjectId,
  project: LegacyProjectSettingsFields | null,
): ModelSelection | null {
  const { defaultModelSelection } = resolveProjectSettings(settings, projectId, project).settings;
  if (defaultModelSelection?.instanceId === provider.instanceId) return defaultModelSelection;
  const model =
    provider.models.find(({ isDefault }) => isDefault === true)?.slug ??
    DEFAULT_MODEL_BY_PROVIDER[provider.driver] ??
    provider.models[0]?.slug;
  return model === undefined ? null : { instanceId: provider.instanceId, model };
}
