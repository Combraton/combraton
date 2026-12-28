import {
  ANTIGRAVITY_DEFAULT_MODEL,
  DEFAULT_MODEL_BY_PROVIDER,
  type ModelSelection,
  type ProjectId,
  type ServerProvider,
  type ServerSettings,
} from "@combraton-base/contracts";

import { type LegacyProjectSettingsFields, resolveProjectSettings } from "./projectSettings.ts";

// The list has the newest of each family first. Fable costs more than the others, so nobody gets it
// without having chosen it.
const usualForOldClaude = (models: ServerProvider["models"]): string | undefined =>
  ["claude-opus-", "claude-sonnet-", ""]
    .flatMap((family) => models.filter(({ slug }) => slug.startsWith(family)))
    .find(({ slug }) => !slug.includes("fable"))?.slug;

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
    (driver === "claudeAgent" ? usualForOldClaude(models) : models[0]?.slug)
  );
}

/**
 * The person's own default for one set-up agent, or `null`. A model that they hid or that the agent no
 * longer has does not count. Their own models cannot be hidden.
 */
export function defaultOfAgent(
  { instanceId, models, modelsIncomplete }: ServerProvider,
  settings: Pick<ServerSettings, "defaultModelSelectionByAgent" | "providerModelPreferences">,
): ModelSelection | null {
  const chosen = settings.defaultModelSelectionByAgent[instanceId];
  if (chosen?.instanceId !== instanceId) return null;
  const listed = models.find(({ slug }) => slug === chosen.model);
  // Some agents name their models only while they run.
  if (listed === undefined && models.length > 0 && modelsIncomplete !== true) return null;
  const hidden = settings.providerModelPreferences?.[instanceId]?.hiddenModels ?? [];
  return hidden.includes(chosen.model) && listed?.isCustom !== true ? null : chosen;
}

/**
 * The model that an agent uses when nobody picks one: the default of the project, then the person's
 * default for this agent, then their default for everything, each only when it is of this agent, and
 * then the usual one of the agent. The server works with it and the page names it, so both ask here.
 */
export function usualModel(
  provider: ServerProvider,
  settings: ServerSettings,
  projectId: ProjectId | null,
  project: LegacyProjectSettingsFields | null,
): ModelSelection | null {
  const { settings: here, sources } = resolveProjectSettings(settings, projectId, project);
  const general = here.defaultModelSelection;
  const ofThis = general?.instanceId === provider.instanceId ? general : null;
  if (ofThis !== null && sources.defaultModelSelection === "project") return ofThis;
  const chosen = defaultOfAgent(provider, settings) ?? ofThis;
  if (chosen !== null) return chosen;
  const model = usualIn(provider);
  return model === undefined ? null : { instanceId: provider.instanceId, model };
}
