import {
  ANTIGRAVITY_DEFAULT_MODEL,
  DEFAULT_MODEL_BY_PROVIDER,
  type ModelSelection,
  type ProjectId,
  type ServerProvider,
  type ServerSettings,
} from "@combraton-base/contracts";

import { type LegacyProjectSettingsFields, resolveProjectSettings } from "./projectSettings.ts";

// An older program of the agent does not know the newest model yet, and a step with it would fail. So the
// one that we know as usual counts only when it is in the list, or when there is no list.
function usualIn({ driver, models }: ServerProvider): string | undefined {
  const known = DEFAULT_MODEL_BY_PROVIDER[driver];
  // This one is in no list: it lets Antigravity choose.
  const isThere =
    models.length === 0 ||
    known === ANTIGRAVITY_DEFAULT_MODEL ||
    models.some(({ slug }) => slug === known);
  return (
    models.find(({ isDefault }) => isDefault === true)?.slug ??
    (isThere ? known : undefined) ??
    models[0]?.slug
  );
}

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
  const model = usualIn(provider);
  return model === undefined ? null : { instanceId: provider.instanceId, model };
}
